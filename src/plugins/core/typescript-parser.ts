/**
 * TypeScript/JavaScript regex/heuristic parser.
 *
 * Extracts structural information from TS/JS/TSX/JSX files including:
 * functions, classes, interfaces, types, enums, React components/hooks,
 * imports, exports, and constants.
 * @module
 */

import type {
  CodemapPlugin,
  FileAnalysis,
  FunctionInfo,
  ClassInfo,
  InterfaceInfo,
  TypeInfo,
  EnumInfo,
  ConstantInfo,
  ImportInfo,
  ExportInfo,
  ComponentInfo,
  HookInfo,
  ParamInfo,
  PropertyInfo,
  LanguageParser,
} from '../../types.js';
import { stripComments } from '../../utils/comment-stripper.js';
import { findBlockEnd, joinAllmanBraces } from '../../utils/brace-counter.js';
import { truncateType, simplifyType, splitTopLevel } from '../../utils/type-truncator.js';
import { estimateTokens, countLoc } from '../../token-estimator.js';

/**
 * Regex source for a generic parameter/argument list with up to four levels of
 * nesting, e.g. `<T, U extends Record<string, Array<T>>>`.
 */
// `=>` inside a type parameter (`<T extends (x: A) => B>`) does not close it
const GENERIC = '<(?:=>|[^<>]|<(?:=>|[^<>]|<(?:=>|[^<>]|<(?:=>|[^<>])*>)*>)*>)*>';

/**
 * Regex source for an ECMAScript identifier: Unicode ID_Start/ID_Continue
 * plus `$`, `_` and ZWNJ/ZWJ. Every regex using it carries the `u` flag.
 */
const ID = String.raw`[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*`;
/** A dotted name (`ns.Base`, `React.Component`) */
const DOTTED_ID = String.raw`[$.\u200C\u200D\p{ID_Continue}]+`;

const ENUM_RE = new RegExp(String.raw`^(export\s+)?(?:declare\s+)?(const\s+)?enum\s+(${ID})`, 'u');
const INTERFACE_RE = new RegExp(
  `^(export\\s+)?(?:default\\s+)?(?:declare\\s+)?interface\\s+(${ID})\\s*(${GENERIC})?(\\s+extends\\s+(.+?))?\\s*\\{`,
  'u'
);
const TYPE_RE = new RegExp(
  `^(export\\s+)?(?:declare\\s+)?type\\s+(${ID})\\s*(${GENERIC})?\\s*=\\s*(.*)`,
  'u'
);
const CLASS_RE = new RegExp(
  `^(export\\s+)?(?:default\\s+)?(?:declare\\s+)?(abstract\\s+)?class\\s+(${ID})\\s*(?:${GENERIC})?` +
    `(\\s+extends\\s+(${DOTTED_ID}(?:\\s*${GENERIC})?))?(\\s+implements\\s+(.+?))?\\s*\\{`,
  'u'
);
const FUNCTION_RE = new RegExp(
  `^(export\\s+)?(?:default\\s+)?(?:declare\\s+)?(async\\s+)?function\\s*(\\*)?\\s*(${ID})\\s*(${GENERIC})?\\s*\\((.*)`,
  'u'
);
// `#name(` is an ES private method
const METHOD_RE = new RegExp(
  `^(public|protected|private)?\\s*(static\\s+)?(?:override\\s+)?(async\\s+)?(#?${ID})\\s*(${GENERIC})?\\s*\\(`,
  'u'
);
// `const f = (…) =>`, `const f = x =>` and generic `const f = <T,>(…) =>`
const ARROW_RE = new RegExp(
  `^(export\\s+)?(const|let|var)\\s+(${ID})\\s*(?::\\s*(.+?))?\\s*=\\s*(async\\s+)?(?:(?:${GENERIC}\\s*)?\\((.*)|(${ID})\\s*=>)`,
  'u'
);
// Matched against comment/string-stripped lines, so `declare module 'x' {`
// appears with its module name blanked out.
const NAMESPACE_RE = new RegExp(
  String.raw`^(?:export\s+)?(?:declare\s+)?(?:namespace|module)\s+${DOTTED_ID}\s*\{|^(?:export\s+)?declare\s+(?:module\b[^{]*|global\s*)\{`,
  'u'
);

/**
 * Compute the block nesting depth at the start of every line.
 *
 * Braces opened by `namespace X {` / `declare module '…' {` / `declare global {`
 * are transparent, so their members still count as top-level declarations.
 */
function computeLineDepths(lines: readonly string[]): number[] {
  const depths: number[] = [];
  const stack: boolean[] = []; // true = counts towards depth
  let depth = 0;
  for (const line of lines) {
    depths.push(depth);
    const transparentOpen = NAMESPACE_RE.test(line.trim());
    let firstOpen = true;
    for (const ch of line) {
      if (ch === '{') {
        const counts = !(transparentOpen && firstOpen);
        firstOpen = false;
        stack.push(counts);
        if (counts) depth++;
      } else if (ch === '}') {
        const counted = stack.pop();
        if (counted) depth--;
      }
    }
  }
  return depths;
}

/**
 * Find the line that closes the block whose opening brace is the last
 * character of `header` on line `lineIdx` (so braces inside generic
 * constraints such as `<T extends { id: string }>` are not mistaken for it).
 */
function findBodyEnd(lines: readonly string[], lineIdx: number, header: string): number {
  const line = lines[lineIdx]!;
  const col = line.indexOf(header) + header.length - 1;
  /* v8 ignore next -- `header` is a match of this line and always ends with `{` */
  if (col < 0 || line[col] !== '{') return findBlockEnd(lines, lineIdx);
  return blockEndFrom(lines, lineIdx, col);
}

/** Line closing the block whose `{` is at `lines[lineIdx][col]`. */
function blockEndFrom(lines: readonly string[], lineIdx: number, col: number): number {
  let depth = 0;
  for (let i = lineIdx; i < lines.length; i++) {
    const text = i === lineIdx ? lines[i]!.slice(col) : lines[i]!;
    for (const ch of text) {
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return lines.length - 1;
}

/**
 * Line closing the body of the function or method starting on `startLine`:
 * the block of the first `{` outside the parameter list and type parameters,
 * so `{}` in parameter defaults or destructuring (`f(o = {})`) and
 * `<T extends { id: string }>` are skipped. With `stopAtSemicolon`, a `;`
 * before any body ends a body-less declaration on its own line.
 */
function functionBodyEnd(
  lines: readonly string[],
  startLine: number,
  stopAtSemicolon = false
): number {
  let parens = 0;
  let angle = 0;
  let seenParams = false;
  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i]!;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j]!;
      if (!seenParams && ch === '<') angle++;
      else if (!seenParams && ch === '>' && angle > 0 && line[j - 1] !== '=') angle--;
      else if (angle > 0) continue;
      else if (ch === '(') {
        parens++;
        seenParams = true;
      } else if (ch === ')') parens--;
      else if (parens === 0 && stopAtSemicolon && ch === ';') return i;
      else if (parens === 0 && ch === '{') return blockEndFrom(lines, i, j);
    }
  }
  return findBlockEnd(lines, startLine);
}

/**
 * A line ending like this continues its expression on the next line. A
 * trailing `>` does not (`=> <Item />`, `as Map<K, V>`); `=>` does.
 */
const EXPR_CONTINUES_NEXT =
  /(?:=>|[-+*/%&|^!~?:=<,.([{]|\b(?:as|satisfies|in|instanceof|typeof|keyof|new|await|void|yield))$/;

/** A line starting like this continues the expression of the previous line. */
const EXPR_CONTINUES_PREVIOUS = /^(?:[-+*/%&|^?:=<>,.([]|(?:as|satisfies|in|instanceof)\b)/;

/**
 * Line ending the statement that starts on `startLine` (an arrow function
 * with an expression body, `const f = (x) => x * 2`): its first `;` outside
 * brackets, or else the last line before a line that cannot continue it.
 */
function expressionEnd(lines: readonly string[], startLine: number): number {
  let depth = 0;
  let last = startLine;
  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i]!;
    const text = line.trim();
    if (!text) continue;
    if (
      depth <= 0 &&
      i > last &&
      !EXPR_CONTINUES_NEXT.test(lines[last]!.trim()) &&
      !EXPR_CONTINUES_PREVIOUS.test(text)
    ) {
      return last;
    }
    last = i;
    for (const ch of line) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (ch === ';' && depth <= 0) return i;
    }
  }
  return last;
}

/**
 * End line of a function declaration: the line of its `;` for body-less
 * declarations (overload signatures, `declare function`), otherwise the line
 * closing its body.
 */
function findFunctionEnd(lines: readonly string[], startLine: number): number {
  return functionBodyEnd(lines, startLine, true);
}

/**
 * Parse TypeScript/JavaScript source file.
 */
function parseTypeScript(content: string, filePath: string): FileAnalysis {
  const spans: Array<[number, number]> = [];
  const stripped = stripComments(content, 'typescript', spans);
  const { text, literals } = maskStringLiterals(content, stripped, spans);
  const lines = joinAllmanBraces(text.split('\n'));
  const rawLines = content.split('\n');

  const functions: FunctionInfo[] = [];
  const classes: ClassInfo[] = [];
  const interfaces: InterfaceInfo[] = [];
  const types: TypeInfo[] = [];
  const enums: EnumInfo[] = [];
  const constants: ConstantInfo[] = [];
  const imports: ImportInfo[] = [];
  const exports: ExportInfo[] = [];
  const components: ComponentInfo[] = [];
  const hooks: HookInfo[] = [];

  const isTsx = filePath.endsWith('.tsx') || filePath.endsWith('.jsx');
  const lineDepths = computeLineDepths(lines);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();

    // Skip empty lines
    if (!trimmed) continue;

    // Only top-level declarations belong in the map: helpers declared inside
    // function bodies (e.g. `const handle = () => {}` in a component) do not.
    if (lineDepths[i]! > 0) continue;

    // ─── Imports ──────────────────────────────────────────
    // Use raw lines for import/re-export matching because
    // the comment stripper removes string literals (module specifiers).
    const rawTrimmed = rawLines[i]!.trim();

    // Handle multi-line imports: import { ... \n ... } from '...'
    if (
      /^import\s+(type\s+)?([$\u200C\u200D\p{ID_Continue}]+\s*,\s*)?\{/u.test(rawTrimmed) &&
      !rawTrimmed.includes('}')
    ) {
      let collected = rawTrimmed;
      let j = i + 1;
      while (j < rawLines.length) {
        const nextRaw = rawLines[j]!.trim();
        collected += ' ' + nextRaw;
        if (nextRaw.includes('}')) {
          // Might need to grab from line too
          if (!collected.includes('from')) {
            j++;
            if (j < rawLines.length) {
              collected += ' ' + rawLines[j]!.trim();
            }
          }
          break;
        }
        j++;
      }
      parseImport(collected, rawLines, i, imports);
      i = j;
      continue;
    } else {
      parseImport(rawTrimmed, rawLines, i, imports);
    }

    // ─── Re-exports ───────────────────────────────────────
    // Handle multi-line: export (type)? { ... } from '...'
    if (/^export\s+(type\s+)?\{/.test(rawTrimmed) && rawTrimmed.includes('from')) {
      parseReExport(rawTrimmed, exports);
    } else if (/^export\s+(type\s+)?\{/.test(rawTrimmed) && !rawTrimmed.includes('}')) {
      // Multi-line re-export: collect lines until closing brace + from
      let collected = rawTrimmed;
      let j = i + 1;
      while (j < rawLines.length) {
        const nextRaw = rawLines[j]!.trim();
        collected += ' ' + nextRaw;
        if (nextRaw.includes('from')) {
          break;
        }
        j++;
      }
      parseReExport(collected, exports);
      i = j;
      continue;
    } else {
      parseReExport(rawTrimmed, exports);
    }

    // ─── Enums ────────────────────────────────────────────
    const enumMatch = trimmed.match(ENUM_RE);
    if (enumMatch) {
      const endLine = findBlockEnd(lines, i);
      const body = lines.slice(i, endLine + 1).join('\n');
      const members = extractEnumMembers(body);
      enums.push({
        name: enumMatch[3]!,
        members,
        exported: !!enumMatch[1],
      });
      i = endLine;
      continue;
    }

    // ─── Interfaces ───────────────────────────────────────
    const ifaceMatch = trimmed.match(INTERFACE_RE);
    if (ifaceMatch) {
      const endLine = findBodyEnd(lines, i, ifaceMatch[0]);
      const body = lines.slice(i + 1, endLine).join('\n');
      const extendsStr = ifaceMatch[5];
      const extendsArr = extendsStr ? splitTopLevel(extendsStr) : undefined;
      const generics = ifaceMatch[3] ? extractGenerics(ifaceMatch[3]) : undefined;

      interfaces.push({
        name: ifaceMatch[2]!,
        extends: extendsArr,
        properties: extractProperties(body),
        methods: extractInterfaceMethods(body),
        exported: !!ifaceMatch[1],
        generics,
      });
      i = endLine;
      continue;
    }

    // ─── Type aliases ─────────────────────────────────────
    // Use raw line so string literal type values (e.g. 'admin' | 'editor') are preserved
    const rawForType = rawLines[i]!.trim();
    const typeMatch = rawForType.match(TYPE_RE);
    if (typeMatch) {
      let typeValue = typeMatch[4]!.trim();
      // Multi-line type — collect until semicolon
      if (!typeValue.endsWith(';')) {
        let j = i + 1;
        while (j < rawLines.length) {
          const nextLine = rawLines[j]!.trim();
          typeValue += ' ' + nextLine;
          if (nextLine.endsWith(';') || nextLine === '') break;
          j++;
        }
      }
      typeValue = typeValue.replace(/;$/, '').trim();
      const generics = typeMatch[3] ? extractGenerics(typeMatch[3]) : undefined;

      types.push({
        name: typeMatch[2]!,
        type: truncateType(simplifyType(typeValue)),
        exported: !!typeMatch[1],
        generics,
      });
      continue;
    }

    // ─── Classes ──────────────────────────────────────────
    const classMatch = trimmed.match(CLASS_RE);
    if (classMatch) {
      const endLine = findBodyEnd(lines, i, classMatch[0]);
      const bodyLines = lines.slice(i + 1, endLine);
      const classBody = bodyLines.join('\n');

      const implementsStr = classMatch[7];
      const implementsArr = implementsStr ? splitTopLevel(implementsStr) : undefined;

      // Check for decorators on previous lines
      const decorators = collectDecorators(lines, i);

      classes.push({
        name: classMatch[3]!,
        extends: classMatch[5]?.replace(/\s+/g, ''),
        implements: implementsArr,
        methods: extractClassMethods(bodyLines),
        properties: extractProperties(classBody),
        exported: !!classMatch[1],
        abstract: !!classMatch[2],
        decorators: decorators.length > 0 ? decorators : undefined,
        loc: endLine - i + 1,
      });
      i = endLine;
      continue;
    }

    // ─── Function declarations ────────────────────────────
    const funcMatch = trimmed.match(FUNCTION_RE);
    if (funcMatch) {
      const endLine = findFunctionEnd(lines, i);
      const fullSig = collectSignature(lines, i);
      const params = parseParams(fullSig);
      const returnType = extractReturnType(fullSig);
      const decorators = collectDecorators(lines, i);

      const funcInfo: FunctionInfo = {
        name: funcMatch[4]!,
        params,
        returnType,
        exported: !!funcMatch[1],
        async: !!funcMatch[2],
        generator: !!funcMatch[3],
        loc: endLine - i + 1,
        decorators: decorators.length > 0 ? decorators : undefined,
      };

      // Check if it's a React component or hook
      if (isPascalCase(funcMatch[4]!) && isTsx) {
        components.push({ ...funcInfo, kind: 'component' });
      } else if (funcMatch[4]!.startsWith('use') && funcMatch[4]!.length > 3) {
        hooks.push({ ...funcInfo, kind: 'hook' });
      } else {
        functions.push(funcInfo);
      }
      i = endLine;
      continue;
    }

    // ─── Arrow functions / const declarations ─────────────
    const arrowMatch = trimmed.match(ARROW_RE);
    if (arrowMatch) {
      const name = arrowMatch[3]!;
      const isAsync = !!arrowMatch[5];
      const fullSig = collectSignature(lines, i);
      // A block body (`=> {`) ends with its block, skipping `{}` in the
      // parameters; an expression body (`=> ({ … })`, `=> x`) keeps the
      // plain brace scan
      const afterArrow = fullSig.slice(fullSig.lastIndexOf('=>') + 2).trimStart();
      const endLine = afterArrow.startsWith('{')
        ? functionBodyEnd(lines, i)
        : expressionEnd(lines, i);
      const params = parseParams(fullSig);
      const typeAnnotation = arrowMatch[4];
      const returnType = typeAnnotation
        ? extractReturnTypeFromAnnotation(typeAnnotation)
        : extractArrowReturnType(fullSig);

      const funcInfo: FunctionInfo = {
        name,
        params,
        returnType,
        exported: !!arrowMatch[1],
        async: isAsync,
        loc: endLine - i + 1,
      };

      if (isPascalCase(name) && isTsx) {
        components.push({ ...funcInfo, kind: 'component' });
      } else if (name.startsWith('use') && name.length > 3) {
        hooks.push({ ...funcInfo, kind: 'hook' });
      } else {
        // Check if it's actually a constant (no arrow/function body). The
        // body may start on the next line (`=>` ends the signature line).
        const isFunction = /=>|function/.test(fullSig);
        if (isFunction) {
          functions.push(funcInfo);
        } else {
          constants.push({
            name,
            type: typeAnnotation ? truncateType(simplifyType(typeAnnotation)) : 'unknown',
            exported: !!arrowMatch[1],
          });
        }
      }
      continue;
    }

    // ─── Constants (non-function, top-level only) ──────────
    // Only match top-level constants (no leading whitespace in original line)
    // to avoid capturing local variables inside function bodies.
    const originalLine = rawLines[i]!;
    const indent = originalLine.length - originalLine.trimStart().length;
    if (indent === 0) {
      const constMatch = trimmed.match(
        /^(export\s+)?(const|let|var)\s+([$\u200C\u200D\p{ID_Continue}]+)\s*(?::\s*(.+?))?\s*=\s*(?!.*(?:=>|\bfunction\b))/u
      );
      if (constMatch && !trimmed.includes('=>') && !trimmed.includes('function')) {
        constants.push({
          name: constMatch[3]!,
          type: constMatch[4] ? truncateType(simplifyType(constMatch[4])) : 'unknown',
          exported: !!constMatch[1],
        });
        continue;
      }
    }

    // ─── Named exports ───────────────────────────────────
    const namedExportMatch = trimmed.match(/^export\s+(?:type\s+)?\{(.+?)\}\s*;?$/);
    if (namedExportMatch) {
      const names = namedExportMatch[1]!.split(',').map(exportedName).filter(Boolean);
      exports.push({ names, isReExport: false });
      continue;
    }
  }

  return unmaskStringLiterals(literals, {
    path: filePath,
    language: 'typescript',
    loc: countLoc(content, 'typescript'),
    estimatedTokens: estimateTokens(content, 'typescript'),
    imports,
    exports,
    functions,
    classes,
    interfaces,
    types,
    enums,
    constants,
    components: components.length > 0 ? components : undefined,
    hooks: hooks.length > 0 ? hooks : undefined,
  });
}

// ─── String literals ─────────────────────────────────────────────

// The comment stripper blanks string literals so their text cannot look like
// code, but literal types and defaults (`mode: 'read' | 'write'`) belong in
// the map. Each one-line literal is put back as its quotes around private-use
// characters encoding its text's id: no whitespace, bracket or identifier
// characters, so structure scans and declaration patterns see an opaque word.
// The parse result is decoded afterwards. (U+E000/U+E001 are taken by the
// Kotlin/Swift brace mask.)
const LITERAL_DIGIT = 0xe100;
const LITERAL_BASE = 4096;
const LITERAL_FILL = '\uf100';
const LITERAL_RUN = /[\ue100-\uf100]+/g;

function maskStringLiterals(
  content: string,
  stripped: string,
  spans: readonly (readonly [number, number])[]
): { text: string; literals: Map<string, string> } {
  const literals = new Map<string, string>(); // encoded body → literal body
  const codes = new Map<string, string>(); // literal body → encoded body
  let text = '';
  let last = 0;
  for (const [start, end] of spans) {
    const quote = content[start]!;
    const body = content.slice(start + 1, end - 1);
    const id = codes.size;
    // Unterminated and multi-line literals stay blank, as do one-character
    // literals once the single code character has run out of ids
    if (content[end - 1] !== quote || end - start < 2 || body.includes('\n')) continue;
    /* v8 ignore next -- needs more than 4,096 distinct literals in one file */
    if (body.length === 1 && id >= LITERAL_BASE && !codes.has(body)) continue;
    let code = codes.get(body);
    if (code === undefined) {
      code = (
        String.fromCharCode(LITERAL_DIGIT + (id % LITERAL_BASE)) +
        String.fromCharCode(LITERAL_DIGIT + (Math.floor(id / LITERAL_BASE) % LITERAL_BASE)) +
        LITERAL_FILL.repeat(Math.max(0, body.length - 2))
      ).slice(0, body.length);
      codes.set(body, code);
      literals.set(code, body);
    }
    text += stripped.slice(last, start) + quote + code + quote;
    last = end;
  }
  return { text: text + stripped.slice(last), literals };
}

/** Decode the literals masked by {@link maskStringLiterals} in every string of `value`. */
function unmaskStringLiterals<T>(literals: ReadonlyMap<string, string>, value: T): T {
  if (typeof value === 'string') {
    // A run cut short by truncateType decodes to as many characters of its literal
    return value.replace(
      LITERAL_RUN,
      (run) =>
        literals.get(run) ??
        [...literals].find(([code]) => code.startsWith(run))?.[1].slice(0, run.length) ??
        run
    ) as T;
  }
  if (Array.isArray(value)) {
    return value.map((v: unknown) => unmaskStringLiterals(literals, v)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = unmaskStringLiterals(literals, v);
    return out as T;
  }
  return value;
}

// ─── Helper Functions ─────────────────────────────────────────────

/**
 * Name under which a specifier is exported by the source module:
 * `foo as bar` → `foo`, `type Foo` → `Foo`.
 */
function importedName(spec: string): string {
  return spec
    .trim()
    .replace(/^type\s+/, '')
    .split(/\s+as\s+/)[0]!
    .trim();
}

/** Net count of open `<` `(` `[` in a type (`=>` does not close a `<`). */
function typeBracketDepth(text: string): number {
  let n = 0;
  for (let j = 0; j < text.length; j++) {
    const ch = text[j]!;
    if (ch === '<' || ch === '(' || ch === '[') n++;
    else if ((ch === '>' && text[j - 1] !== '=') || ch === ')' || ch === ']') n--;
  }
  return n;
}

/**
 * Name under which a specifier is exported by the re-exporting module:
 * `foo as bar` → `bar`, `type Foo` → `Foo`.
 */
function exportedName(spec: string): string {
  return spec
    .trim()
    .replace(/^type\s+/, '')
    .split(/\s+as\s+/)
    .pop()!
    .trim();
}

function parseImport(
  line: string,
  _rawLines: readonly string[],
  _lineIdx: number,
  imports: ImportInfo[]
): void {
  const push = (from: string, names: string[], typeOnly?: boolean): void => {
    imports.push({
      from,
      names,
      kind: isExternalModule(from) ? 'external' : 'internal',
      ...(typeOnly !== undefined && { isTypeOnly: typeOnly }),
    });
  };

  // import { A, B as C, type D } from 'module'
  // import Default, { A } from 'module'
  const namedMatch = line.match(
    /^import\s+(type\s+)?(?:([$\u200C\u200D\p{ID_Continue}]+)\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/u
  );
  if (namedMatch) {
    const names = namedMatch[3]!.split(',').map(importedName).filter(Boolean);
    if (namedMatch[2]) names.unshift(namedMatch[2]);
    push(namedMatch[4]!, names, !!namedMatch[1]);
    return;
  }

  // import * as NS from 'module'  /  import Default, * as NS from 'module'
  const nsMatch = line.match(
    /^import\s+(?:type\s+)?(?:([$\u200C\u200D\p{ID_Continue}]+)\s*,\s*)?\*\s+as\s+([$\u200C\u200D\p{ID_Continue}]+)\s+from\s*['"]([^'"]+)['"]/u
  );
  if (nsMatch) {
    const names = ['* as ' + nsMatch[2]!];
    if (nsMatch[1]) names.unshift(nsMatch[1]);
    push(nsMatch[3]!, names);
    return;
  }

  // import Default from 'module'
  const defaultMatch = line.match(
    /^import\s+(type\s+)?([$\u200C\u200D\p{ID_Continue}]+)\s+from\s*['"]([^'"]+)['"]/u
  );
  if (defaultMatch) {
    push(defaultMatch[3]!, [defaultMatch[2]!], !!defaultMatch[1]);
    return;
  }

  // import 'module' (side-effect import: still a dependency edge)
  const sideEffectMatch = line.match(/^import\s*['"]([^'"]+)['"]/);
  if (sideEffectMatch) {
    push(sideEffectMatch[1]!, []);
  }
}

function parseReExport(line: string, exports: ExportInfo[]): void {
  const match = line.match(/^export\s+(?:type\s+)?\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/);
  if (match) {
    const names = match[1]!.split(',').map(exportedName).filter(Boolean);
    exports.push({
      from: match[2],
      names,
      isReExport: true,
    });
    return;
  }

  // export * from 'module'
  const starMatch = line.match(
    /^export\s+\*\s+(?:as\s+([$\u200C\u200D\p{ID_Continue}]+)\s+)?from\s+['"]([^'"]+)['"]/u
  );
  if (starMatch) {
    exports.push({
      from: starMatch[2],
      names: starMatch[1] ? [starMatch[1]] : ['*'],
      isReExport: true,
    });
  }
}

function isExternalModule(from: string): boolean {
  return !from.startsWith('.') && !from.startsWith('/');
}

function isPascalCase(name: string): boolean {
  return /^\p{Lu}[\p{L}\p{Nd}]*$/u.test(name);
}

function collectDecorators(lines: readonly string[], lineIdx: number): string[] {
  const decorators: string[] = [];
  let j = lineIdx - 1;
  while (j >= 0) {
    const prev = lines[j]!.trim();
    const decMatch = prev.match(/^@(\w+)/);
    if (decMatch) {
      decorators.unshift(decMatch[1]!);
      j--;
    } else {
      break;
    }
  }
  return decorators;
}

function collectSignature(lines: readonly string[], startLine: number): string {
  let sig = '';
  let parenDepth = 0;
  let foundOpen = false;
  // Type parameters before the list (`<T extends (...a: A[]) => R>`) hold
  // parentheses and `=>` that belong to the type, not to the signature
  let angle = 0;

  for (let i = startLine; i < lines.length && i < startLine + 30; i++) {
    const line = lines[i]!;
    sig += (sig ? ' ' : '') + line.trim();

    for (let j = 0; j < line.length; j++) {
      const ch = line[j]!;
      if (!foundOpen && ch === '<') {
        angle++;
        continue;
      }
      if (!foundOpen && ch === '>' && angle > 0 && line[j - 1] !== '=') {
        angle--;
        continue;
      }
      if (angle > 0) continue;
      if (ch === '(') {
        parenDepth++;
        foundOpen = true;
      } else if (ch === ')') {
        parenDepth--;
        if (foundOpen && parenDepth === 0) {
          // Collect a bit more for return type
          const rest = lines[i]!.slice(lines[i]!.indexOf(')') + 1);
          if (rest.includes('{') || rest.includes('=>') || rest.includes(';')) {
            return sig;
          }
          // Maybe return type on next line; a return type left open on this
          // line (`): Map<` / `string,` / `> =>`) continues until it closes
          let open = typeBracketDepth(rest);
          for (let k = i + 1; k < lines.length && k < startLine + 30; k++) {
            sig += ' ' + lines[k]!.trim();
            if (open <= 0) break;
            open += typeBracketDepth(lines[k]!);
            if (open <= 0) break;
          }
          return sig;
        }
      }
    }

    if (angle === 0 && parenDepth === 0 && (line.includes('{') || line.includes('=>'))) {
      return sig;
    }
  }

  return sig;
}

/**
 * Text between the parameter list's parentheses: the first `(` outside type
 * parameters (`f<T extends (x: A) => B>(…)`) up to its matching `)`, so
 * function-typed parameters (`cb: (e: Event) => void`) are kept whole.
 */
function paramListText(signature: string): string | null {
  let angle = 0;
  let start = -1;
  for (let i = 0; i < signature.length; i++) {
    const ch = signature[i];
    if (ch === '<') angle++;
    else if (ch === '>' && signature[i - 1] !== '=' && angle > 0) angle--;
    else if (ch === '(' && angle === 0) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < signature.length; i++) {
    if (signature[i] === '(') depth++;
    else if (signature[i] === ')' && --depth === 0) return signature.slice(start + 1, i);
  }
  return signature.slice(start + 1);
}

function parseParams(signature: string): ParamInfo[] {
  const paramsStr = paramListText(signature);
  if (!paramsStr?.trim()) return [];

  const params: ParamInfo[] = [];
  for (const raw of splitTopLevel(paramsStr)) {
    const p = parseOneParam(raw);
    if (p) params.push(p);
  }
  return params;
}

/** One parameter; `raw` is non-empty (parseParams drops empty parts). */
function parseOneParam(raw: string): ParamInfo | null {
  // Remove decorators and constructor parameter-property modifiers
  const cleaned = raw
    .replace(/^@\w+\s*(\(.*?\))?\s*/, '')
    .replace(/^(?:(?:public|private|protected|readonly|override)\s+)+/, '');
  if (!cleaned) return null;

  // Handle destructured params: { a, b }: Type
  const destructMatch = cleaned.match(
    /^(\{[^}]+\}|\[[^\]]+\])\s*(?::\s*(.+?))?(?:\s*=(?!>)\s*(.+))?$/
  );
  if (destructMatch) {
    return {
      name: destructMatch[1]!,
      type: destructMatch[2] ? truncateType(simplifyType(destructMatch[2])) : 'unknown',
      defaultValue: destructMatch[3],
      optional: !!destructMatch[3],
    };
  }

  // name?: Type = default (a string default is blanked by the comment
  // stripper, leaving `s =`; `=>` inside a function type is not a default)
  const match = cleaned.match(
    /^(\.\.\.)?([$\u200C\u200D\p{ID_Continue}]+)(\?)?\s*(?::\s*(.+?))?(?:\s*(=)(?!>)\s*(.*))?$/u
  );
  if (!match) return null;

  const name = (match[1] ?? '') + match[2]!;
  return {
    name,
    type: match[4] ? truncateType(simplifyType(match[4])) : 'unknown',
    optional: !!match[3] || !!match[5],
    defaultValue: match[6] || undefined,
  };
}

function extractReturnType(signature: string): string {
  // Find the parameter list's closing paren (skipping type parameters such as
  // `<T extends (x: A) => B>`), then look for : Type
  let parenDepth = 0;
  let afterParen = -1;
  let angle = 0;
  let seenParams = false;

  for (let i = 0; i < signature.length; i++) {
    if (!seenParams && signature[i] === '<') angle++;
    else if (!seenParams && signature[i] === '>' && angle > 0 && signature[i - 1] !== '=') angle--;
    else if (angle > 0) continue;
    else if (signature[i] === '(') {
      parenDepth++;
      seenParams = true;
    } else if (signature[i] === ')') {
      parenDepth--;
      if (parenDepth === 0) {
        afterParen = i + 1;
        break;
      }
    }
  }

  if (afterParen === -1) return 'void';

  const rest = signature.slice(afterParen).trim();
  const colonMatch = rest.match(/^:\s*(.+?)(?:\s*\{|\s*;\s*$|$)/);
  if (colonMatch) {
    return truncateType(simplifyType(colonMatch[1]!.trim()));
  }

  return 'void';
}

function extractReturnTypeFromAnnotation(annotation: string): string {
  // For const fn: (args) => RetType = ...
  const arrowMatch = annotation.match(/=>\s*(.+)$/);
  if (arrowMatch) {
    return truncateType(simplifyType(arrowMatch[1]!.trim()));
  }
  return truncateType(simplifyType(annotation));
}

function extractArrowReturnType(signature: string): string {
  // Parameter list: the first `(` outside type parameters (`<T extends (a: A) => B>`)
  let angle = 0;
  let depth = 0;
  let afterParen = -1;
  for (let i = 0; i < signature.length && afterParen < 0; i++) {
    const ch = signature[i]!;
    if (depth === 0 && ch === '<') angle++;
    else if (depth === 0 && ch === '>' && angle > 0 && signature[i - 1] !== '=') angle--;
    else if (angle > 0) continue;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) afterParen = i + 1;
  }
  if (afterParen < 0) return 'void';

  // `: ReturnType` up to the arrow: the first `=>` outside the return type's
  // own brackets (`Promise<(x: number) => void>`, `(cb: () => void) => …`)
  let open = 0;
  for (let i = afterParen; i < signature.length - 1; i++) {
    const ch = signature[i]!;
    if (ch === '=' && signature[i + 1] === '>') {
      if (open === 0) {
        const colonMatch = signature
          .slice(afterParen, i)
          .trim()
          .match(/^:\s*(.+)/);
        return colonMatch ? truncateType(simplifyType(colonMatch[1]!.trim())) : 'void';
      }
      i++;
    } else if (ch === '<' || ch === '(' || ch === '[' || ch === '{') open++;
    else if (ch === '>' || ch === ')' || ch === ']' || ch === '}') open--;
  }

  return 'void';
}

function extractEnumMembers(body: string): string[] {
  const members: string[] = [];
  let first = true;

  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (first) {
      first = false;
      continue; // Skip the enum declaration line
    }
    const memberMatch = trimmed.match(/^([$\u200C\u200D\p{ID_Continue}]+)/u);
    if (memberMatch && memberMatch[1] !== '}') {
      members.push(memberMatch[1]!);
    }
  }

  return members;
}

function extractProperties(body: string): PropertyInfo[] {
  const props: PropertyInfo[] = [];
  const lines = body.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();

    const propMatch = trimmed.match(
      /^(public|protected|private)?\s*(static\s+)?(readonly\s+)?([$\u200C\u200D\p{ID_Continue}]+)(\?)?\s*:\s*(.+?)\s*[;,]?\s*$/u
    );
    if (propMatch && !trimmed.includes('(')) {
      props.push({
        name: propMatch[4]!,
        type: truncateType(simplifyType(propMatch[6]!)),
        scope: propMatch[1] as PropertyInfo['scope'],
        static: !!propMatch[2],
        readonly: !!propMatch[3],
        optional: !!propMatch[5],
      });
    }
  }

  return props;
}

function extractClassMethods(bodyLines: readonly string[]): FunctionInfo[] {
  const methods: FunctionInfo[] = [];
  // Members sit at the class body's own indentation; deeper lines belong to a
  // member's body (e.g. a call such as `listener(delta)` inside an
  // arrow-function property) and are never methods.
  const indentOf = (l: string): number => /^\s*/.exec(l)![0].length;
  // (the first member's indentation: multi-line template literals can hold
  // less-indented lines)
  const firstMember = bodyLines.find((l) => l.trim());
  const memberIndent = firstMember === undefined ? 0 : indentOf(firstMember);

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i]!;
    const trimmed = line.trim();
    if (!trimmed || indentOf(line) !== memberIndent) continue;

    const methodMatch = trimmed.match(METHOD_RE);
    if (
      methodMatch &&
      methodMatch[4] !== 'if' &&
      methodMatch[4] !== 'for' &&
      methodMatch[4] !== 'while'
    ) {
      const endLine = functionBodyEnd(bodyLines, i);
      const fullSig = collectSignature(bodyLines, i);
      const params = parseParams(fullSig);
      const returnType = extractReturnType(fullSig);
      const decorators = collectDecorators(bodyLines, i);

      methods.push({
        name: methodMatch[4]!,
        params,
        returnType,
        exported: true, // class methods are accessible via the class
        async: !!methodMatch[3],
        static: !!methodMatch[2],
        scope: methodMatch[4]!.startsWith('#')
          ? 'private'
          : ((methodMatch[1] as FunctionInfo['scope']) ?? 'public'),
        loc: endLine - i + 1,
        decorators: decorators.length > 0 ? decorators : undefined,
      });
      i = endLine;
    }
  }

  return methods;
}

function extractInterfaceMethods(body: string): FunctionInfo[] {
  const methods: FunctionInfo[] = [];
  const lines = body.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    // `name?(…)` (optional method) is matched too
    const methodMatch = trimmed.match(
      /^([$\u200C\u200D\p{ID_Continue}]+)\??\s*(<[^>]*>)?\s*\((.+?)?\)\s*:\s*(.+?)\s*[;,]?\s*$/u
    );
    if (methodMatch) {
      methods.push({
        name: methodMatch[1]!,
        params: methodMatch[3] ? parseParams('(' + methodMatch[3] + ')') : [],
        returnType: truncateType(simplifyType(methodMatch[4]!)),
        exported: true,
        loc: 1,
      });
    }
  }

  return methods;
}

function extractGenerics(str: string): string[] {
  const inner = str.replace(/^</, '').replace(/>$/, '');
  return splitTopLevel(inner);
}

// ─── Plugin Factory ──────────────────────────────────────────────

const typescriptParser: LanguageParser = {
  name: 'typescript',
  extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.cjs', '.cts'],
  parse: parseTypeScript,
};

/**
 * Create the TypeScript/JavaScript parser plugin.
 */
export function createTypescriptParserPlugin(): CodemapPlugin {
  return {
    name: 'typescript-parser',
    version: '1.0.0',
    install(kernel) {
      kernel.registerParser(typescriptParser);
    },
  };
}

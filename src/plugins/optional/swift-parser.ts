/**
 * Swift language regex/heuristic parser.
 *
 * Extracts structural information from Swift files including:
 * classes, structs, enums, protocols, extensions, functions,
 * init/deinit, properties, typealiases, and imports.
 * @module
 */

import type {
  CodemapPlugin,
  FileAnalysis,
  FunctionInfo,
  ClassInfo,
  InterfaceInfo,
  ImportInfo,
  ConstantInfo,
  ParamInfo,
  PropertyInfo,
  TypeInfo,
  StructInfo,
  LanguageParser,
} from '../../types.js';
import { stripComments, maskBacktickBraces, unmaskBacktickBraces } from '../../utils/comment-stripper.js';
import { findBlockEnd, joinAllmanBraces } from '../../utils/brace-counter.js';
import { truncateType, simplifyType, splitTopLevel } from '../../utils/type-truncator.js';
import { estimateTokens, countLoc } from '../../token-estimator.js';

// ─── Visibility Helpers ───────────────────────────────────────────

type SwiftVisibility = 'public' | 'internal' | 'private' | 'fileprivate' | 'open';

function parseVisibility(raw: string | undefined): SwiftVisibility | undefined {
  const trimmed = raw?.trim();
  if (
    trimmed === 'public' ||
    trimmed === 'internal' ||
    trimmed === 'private' ||
    trimmed === 'fileprivate' ||
    trimmed === 'open'
  ) {
    return trimmed;
  }
  return undefined; // default (internal)
}

function mapScope(
  vis: SwiftVisibility | undefined,
): 'public' | 'protected' | 'private' | undefined {
  if (vis === 'private' || vis === 'fileprivate') return 'private';
  if (vis === 'public' || vis === 'open') return 'public';
  return undefined;
}

function isExported(vis: SwiftVisibility | undefined): boolean {
  return vis === 'public' || vis === 'open';
}

// ─── Access modifier regex prefix ─────────────────────────────────

const ACCESS_PREFIX =
  '(?:(public|private|internal|open|fileprivate)\\s+)?';

// ─── Identifiers and operators (The Swift Programming Language, Lexical Structure) ───

/** identifier-head in the planes U+1xxxx–U+Exxxx: U+n0000–U+nFFFD each */
const SUPPLEMENTARY_HEADS = Array.from(
  { length: 14 },
  (_, k) => `\\u{${(k + 1).toString(16)}0000}-\\u{${(k + 1).toString(16)}FFFD}`,
).join('');

/** identifier-head (letters, `_`, and the Unicode ranges the grammar lists, emoji included) */
const ID_HEAD =
  'A-Za-z_\\u00A8\\u00AA\\u00AD\\u00AF\\u00B2-\\u00B5\\u00B7-\\u00BA\\u00BC-\\u00BE\\u00C0-\\u00D6\\u00D8-\\u00F6' +
  '\\u00F8-\\u00FF\\u0100-\\u02FF\\u0370-\\u167F\\u1681-\\u180D\\u180F-\\u1DBF\\u1E00-\\u1FFF\\u200B-\\u200D' +
  '\\u202A-\\u202E\\u203F-\\u2040\\u2054\\u2060-\\u206F\\u2070-\\u20CF\\u2100-\\u218F\\u2460-\\u24FF' +
  '\\u2776-\\u2793\\u2C00-\\u2DFF\\u2E80-\\u2FFF\\u3004-\\u3007\\u3021-\\u302F\\u3031-\\u303F\\u3040-\\uD7FF' +
  '\\uF900-\\uFD3D\\uFD40-\\uFDCF\\uFDF0-\\uFE1F\\uFE30-\\uFE44\\uFE47-\\uFFFD' +
  SUPPLEMENTARY_HEADS;

/** identifier-character: identifier-head, digits and combining marks */
const ID_CHAR = `${ID_HEAD}0-9\\u0300-\\u036F\\u1DC0-\\u1DFF\\u20D0-\\u20FF\\uFE20-\\uFE2F`;

/** A plain identifier */
const PLAIN_ID = `[${ID_HEAD}][${ID_CHAR}]*`;

/** An identifier, plain or backtick-quoted (`` `default` ``, raw identifiers) */
const ID = `(?:${PLAIN_ID}|\`[^\`\\r\\n]+\`)`;

/** operator-head */
const OP_HEAD =
  '/=\\-+!*%<>&|^~?\\u00A1-\\u00A7\\u00A9\\u00AB\\u00AC\\u00AE\\u00B0-\\u00B1\\u00B6\\u00BB\\u00BF\\u00D7\\u00F7' +
  '\\u2016-\\u2017\\u2020-\\u2027\\u2030-\\u203E\\u2041-\\u2053\\u2055-\\u205E\\u2190-\\u23FF\\u2500-\\u2775' +
  '\\u2794-\\u2BFF\\u2E00-\\u2E7F\\u3001-\\u3003\\u3008-\\u3020\\u3030';

/** operator-character: operator-head and combining marks / variation selectors */
const OP_CHAR = `${OP_HEAD}\\u0300-\\u036F\\u1DC0-\\u1DFF\\u20D0-\\u20FF\\uFE00-\\uFE0F\\uFE20-\\uFE2F\\u{E0100}-\\u{E01EF}`;

/** An operator function name (`+`, `==`, `√`, `..<`) */
const OPERATOR = `(?:[${OP_HEAD}][${OP_CHAR}]*|\\.[.${OP_CHAR}]+)`;

/** `func` with its operator modifier, if any */
const FUNC = '(?:(?:prefix|postfix|infix)\\s+)?func';

const PARAM_RE = new RegExp(`^(?:(${ID})\\s+)?(${ID})\\s*:\\s*(?:inout\\s+)?(.+?)(?:\\s*=\\s*.*)?$`, 'u');
const ATTR_RE = new RegExp(`^@(${PLAIN_ID})`, 'u');
const ATTR_LINE_RE = new RegExp(`^@${PLAIN_ID}(\\s*\\(.*\\))?\\s*$`, 'u');
const ATTR_DECL_RE = new RegExp(`^@${PLAIN_ID}.*\\b(class|struct|enum|protocol|func|extension|var|let|init)\\b`, 'u');
const IMPORT_RE = new RegExp(`^import\\s+(${PLAIN_ID})`, 'u');
const PROTOCOL_FUNC_RE = new RegExp(
  `^(?:(?:static|class)\\s+)?(?:mutating\\s+)?${FUNC}\\s+(${ID}|${OPERATOR})\\s*\\(((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*)\\)\\s*(.*)`,
  'u',
);
const PROTOCOL_PROP_RE = new RegExp(`^(?:static\\s+)?(var|let)\\s+(${ID})\\s*:\\s*([^{]+?)(?:\\s*\\{.*)?$`, 'u');

// Declaration regexes, compiled once (they are matched against every line)
const INIT_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:required\\s+|convenience\\s+)?init[?!]?\\s*\\(((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*)\\)`,
);
const FUNC_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:(static|class)\\s+)?(?:override\\s+)?(?:mutating\\s+)?${FUNC}\\s+(${ID}|${OPERATOR})\\s*\\(((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*)\\)\\s*(.*)`,
  'u',
);
const PROP_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:static\\s+)?(?:lazy\\s+)?(let|var)\\s+(${ID})\\s*(?::\\s*([^={\n]+?))?(?:\\s*=.*)?(?:\\s*$|\\s*\\{)`,
  'u',
);
const TYPEALIAS_RE = new RegExp(
  `^${ACCESS_PREFIX}typealias\\s+(${ID})\\s*=\\s*(.+)`,
  'u',
);
const PROTOCOL_RE = new RegExp(
  `^${ACCESS_PREFIX}protocol\\s+(${ID})(?:\\s*:\\s*(.+?))?\\s*\\{`,
  'u',
);
const EXTENSION_RE = new RegExp(
  `^${ACCESS_PREFIX}extension\\s+(${ID})(?:\\s*:\\s*(.+?))?\\s*\\{`,
  'u',
);
const ENUM_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:indirect\\s+)?enum\\s+(${ID})(?:<(?:[^<>]|<(?:[^<>]|<(?:[^<>]|<[^<>]*>)*>)*>)*>)?(?:\\s*:\\s*(.+?))?\\s*\\{`,
  'u',
);
const STRUCT_RE = new RegExp(
  `^${ACCESS_PREFIX}struct\\s+(${ID})(?:<(?:[^<>]|<(?:[^<>]|<(?:[^<>]|<[^<>]*>)*>)*>)*>)?(?:\\s*:\\s*(.+?))?\\s*\\{`,
  'u',
);
const CLASS_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:final\\s+)?class\\s+(${ID})(?:<(?:[^<>]|<(?:[^<>]|<(?:[^<>]|<[^<>]*>)*>)*>)*>)?(?:\\s*:\\s*(.+?))?\\s*\\{`,
  'u',
);
const TOP_FUNC_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:(?:static|class)\\s+)?(?:override\\s+)?(?:mutating\\s+)?${FUNC}\\s+(${ID}|${OPERATOR})\\s*\\(((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*)\\)\\s*(.*)`,
  'u',
);
const CONST_RE = new RegExp(
  `^${ACCESS_PREFIX}(?:static\\s+)?(?:lazy\\s+)?(let|var)\\s+(${ID})\\s*(?::\\s*(\\S+))?\\s*=`,
  'u',
);

// ─── Param Parsing ────────────────────────────────────────────────

/**
 * Parse Swift parameters string into ParamInfo array.
 * Handles: (label name: Type), (_ name: Type), (name: Type = default), (name: inout Type)
 */
function parseSwiftParams(paramsStr: string): ParamInfo[] {
  const trimmed = paramsStr.trim();
  if (!trimmed) return [];

  const params: ParamInfo[] = [];
  // Top-level commas only; the `>` of `->` does not close a bracket
  const segments = splitTopLevel(trimmed);

  for (const seg of segments) {
    // [label] name: [inout] Type [= default]
    const match = seg.match(
      PARAM_RE,
    );
    if (match) {
      const name = match[2]!;
      const type = match[3]!.trim();
      const hasDefault = seg.includes('=');
      params.push({
        name,
        type: truncateType(simplifyType(type)),
        ...(hasDefault ? { defaultValue: 'default' } : {}),
      });
    }
  }

  return params;
}

/**
 * Extract return type from Swift function signature remainder.
 */
function parseSwiftReturnType(rest: string): string {
  // rest might be: -> ReturnType { or -> ReturnType
  const arrowMatch = rest.match(/->\s*(.+?)(?:\s*\{.*$|\s*$)/);
  if (arrowMatch) {
    const type = arrowMatch[1]!.trim().replace(/\s*\{$/, '').trim();
    if (type) return truncateType(simplifyType(type));
  }
  return 'Void';
}

// ─── Body Extraction ──────────────────────────────────────────────

/**
 * Extract methods from a class/struct/enum/extension body.
 */
function extractSwiftMethods(bodyLines: readonly string[]): FunctionInfo[] {
  const methods: FunctionInfo[] = [];
  let pendingAnnotations: string[] = [];

  for (let i = 0; i < bodyLines.length; i++) {
    const trimmed = bodyLines[i]!.trim();
    if (!trimmed) continue;

    // Collect attributes/decorators
    const attrMatch = trimmed.match(ATTR_RE);
    if (attrMatch && trimmed.match(ATTR_LINE_RE)) {
      pendingAnnotations.push(attrMatch[1]!);
      continue;
    }

    // init/deinit
    const initMatch = trimmed.match(INIT_RE);
    if (initMatch) {
      const vis = parseVisibility(initMatch[1]);
      const paramsStr = initMatch[2] ?? '';
      const hasBody = trimmed.includes('{');
      const endLine = hasBody ? findBlockEnd(bodyLines, i) : i;

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      methods.push({
        name: 'init',
        params: parseSwiftParams(paramsStr),
        returnType: '',
        exported: isExported(vis),
        scope: mapScope(vis),
        loc: hasBody ? endLine - i + 1 : 1,
        decorators,
      });

      if (hasBody) i = endLine;
      continue;
    }

    const deinitMatch = trimmed.match(/^deinit\s*\{/);
    if (deinitMatch) {
      const endLine = findBlockEnd(bodyLines, i);

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      methods.push({
        name: 'deinit',
        params: [],
        returnType: 'Void',
        exported: false,
        loc: endLine - i + 1,
        decorators,
      });

      i = endLine;
      continue;
    }

    // func
    const funcMatch = trimmed.match(FUNC_RE);
    if (funcMatch) {
      const vis = parseVisibility(funcMatch[1]);
      const isStatic = !!funcMatch[2];
      const isMutating = trimmed.includes('mutating');
      const rawName = funcMatch[3]!;
      const name = isMutating ? `mutating ${rawName}` : rawName;
      const paramsStr = funcMatch[4] ?? '';
      const rest = funcMatch[5] ?? '';
      const hasBody = trimmed.includes('{');
      const endLine = hasBody ? findBlockEnd(bodyLines, i) : i;

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      methods.push({
        name,
        params: parseSwiftParams(paramsStr),
        returnType: parseSwiftReturnType(rest),
        exported: isExported(vis),
        static: isStatic,
        scope: mapScope(vis),
        loc: hasBody ? endLine - i + 1 : 1,
        decorators,
      });

      if (hasBody) i = endLine;
      continue;
    }

    pendingAnnotations = [];
  }

  return methods;
}

/**
 * Extract properties from a body.
 */
function extractSwiftProperties(bodyLines: readonly string[]): PropertyInfo[] {
  const props: PropertyInfo[] = [];

  for (const line of bodyLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const propMatch = trimmed.match(PROP_RE);
    if (propMatch) {
      const vis = parseVisibility(propMatch[1]);
      const isLet = propMatch[2] === 'let';
      const isStatic = trimmed.includes('static ');
      const type = propMatch[4]?.trim() ?? 'unknown';

      props.push({
        name: propMatch[3]!,
        type: truncateType(simplifyType(type)),
        scope: mapScope(vis),
        static: isStatic || undefined,
        readonly: isLet,
      });
    }
  }

  return props;
}

/**
 * Extract protocol method/property requirements.
 */
function extractProtocolMethods(bodyLines: readonly string[]): FunctionInfo[] {
  const methods: FunctionInfo[] = [];

  for (let i = 0; i < bodyLines.length; i++) {
    const trimmed = bodyLines[i]!.trim();
    if (!trimmed) continue;

    // init
    const initMatch = trimmed.match(/^(?:mutating\s+)?init[?!]?\s*\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/);
    if (initMatch) {
      methods.push({
        name: 'init',
        params: parseSwiftParams(initMatch[1] ?? ''),
        returnType: '',
        exported: true,
        loc: 1,
      });
      continue;
    }

    // func
    const funcMatch = trimmed.match(
      PROTOCOL_FUNC_RE,
    );
    if (funcMatch) {
      const isMutating = trimmed.includes('mutating');
      const isStatic = trimmed.includes('static ') || trimmed.includes('class ');
      const rawName = funcMatch[1]!;
      const name = isMutating ? `mutating ${rawName}` : rawName;
      const paramsStr = funcMatch[2] ?? '';
      const rest = funcMatch[3] ?? '';

      methods.push({
        name,
        params: parseSwiftParams(paramsStr),
        returnType: parseSwiftReturnType(rest),
        exported: true,
        static: isStatic,
        loc: 1,
      });
      continue;
    }
  }

  return methods;
}

/**
 * Extract protocol property requirements.
 */
function extractProtocolProperties(bodyLines: readonly string[]): PropertyInfo[] {
  const props: PropertyInfo[] = [];

  for (const line of bodyLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // var name: Type { get set }
    const propMatch = trimmed.match(
      PROTOCOL_PROP_RE,
    );
    if (propMatch) {
      const isLet = propMatch[1] === 'let';
      const isReadonly = isLet || (trimmed.includes('{') && trimmed.includes('get') && !trimmed.includes('set'));

      props.push({
        name: propMatch[2]!,
        type: truncateType(simplifyType(propMatch[3]!.trim())),
        readonly: isReadonly,
      });
    }
  }

  return props;
}

// ─── Main Parser ──────────────────────────────────────────────────

/**
 * Parse Swift source file.
 */
function parseSwift(content: string, filePath: string): FileAnalysis {
  // Braces inside backtick-quoted names are not blocks
  const stripped = maskBacktickBraces(stripComments(content, 'swift'));
  const lines = joinAllmanBraces(stripped.split('\n'));

  const functions: FunctionInfo[] = [];
  const classes: ClassInfo[] = [];
  const interfaces: InterfaceInfo[] = [];
  const structs: StructInfo[] = [];
  const imports: ImportInfo[] = [];
  const constants: ConstantInfo[] = [];
  const types: TypeInfo[] = [];

  let pendingAnnotations: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (!trimmed) continue;

    // ─── Attributes / decorators ──────────────────────────
    const attrMatch = trimmed.match(ATTR_RE);
    if (
      attrMatch &&
      !trimmed.match(ATTR_DECL_RE) &&
      trimmed.match(ATTR_LINE_RE)
    ) {
      pendingAnnotations.push(attrMatch[1]!);
      continue;
    }

    // ─── Imports ──────────────────────────────────────────
    const importMatch = trimmed.match(IMPORT_RE);
    if (importMatch) {
      const name = importMatch[1]!;
      // Standard Apple frameworks are external
      const isExternal =
        name === 'Foundation' ||
        name === 'UIKit' ||
        name === 'SwiftUI' ||
        name === 'Combine' ||
        name === 'CoreData' ||
        name === 'CoreGraphics' ||
        name === 'MapKit' ||
        name === 'AppKit' ||
        name === 'XCTest' ||
        name === 'Darwin' ||
        name === 'Dispatch' ||
        name === 'os';
      imports.push({
        from: name,
        names: [name],
        kind: isExternal ? 'external' : 'internal',
      });
      pendingAnnotations = [];
      continue;
    }

    // ─── Typealias ────────────────────────────────────────
    const typealiasMatch = trimmed.match(TYPEALIAS_RE);
    if (typealiasMatch) {
      const vis = parseVisibility(typealiasMatch[1]);
      types.push({
        name: typealiasMatch[2]!,
        type: truncateType(simplifyType(typealiasMatch[3]!.trim())),
        exported: isExported(vis),
      });
      pendingAnnotations = [];
      continue;
    }

    // ─── Protocol ─────────────────────────────────────────
    const protocolMatch = trimmed.match(PROTOCOL_RE);
    if (protocolMatch) {
      const vis = parseVisibility(protocolMatch[1]);
      const name = protocolMatch[2]!;
      const extendsStr = protocolMatch[3];
      const extendsArr = extendsStr
        ? splitTopLevel(extendsStr)
        : undefined;

      const endLine = findBlockEnd(lines, i);
      const bodyLines = lines.slice(i + 1, endLine);

      pendingAnnotations = [];

      interfaces.push({
        name,
        extends: extendsArr,
        properties: extractProtocolProperties(bodyLines),
        methods: extractProtocolMethods(bodyLines),
        exported: isExported(vis),
      });

      i = endLine;
      continue;
    }

    // ─── Extension ────────────────────────────────────────
    const extensionMatch = trimmed.match(EXTENSION_RE);
    if (extensionMatch) {
      const vis = parseVisibility(extensionMatch[1]);
      const name = extensionMatch[2]!;
      const conformsStr = extensionMatch[3];
      const conformsArr = conformsStr
        ? splitTopLevel(conformsStr)
        : undefined;

      const endLine = findBlockEnd(lines, i);
      const bodyLines = lines.slice(i + 1, endLine);

      pendingAnnotations = [];

      structs.push({
        name,
        fields: [],
        methods: extractSwiftMethods(bodyLines),
        exported: isExported(vis),
        embeds: conformsArr,
      });

      i = endLine;
      continue;
    }

    // ─── Enum ─────────────────────────────────────────────
    const enumMatch = trimmed.match(ENUM_RE);
    if (enumMatch) {
      const vis = parseVisibility(enumMatch[1]);
      const name = enumMatch[2]!;
      const rawTypesStr = enumMatch[3];
      let extendsName: string | undefined;
      let implementsArr: string[] | undefined;

      if (rawTypesStr) {
        const parts = splitTopLevel(rawTypesStr);
        // First element could be a raw type (String, Int, etc.) or protocol
        for (const p of parts) {
          const lc = p.toLowerCase();
          if (
            !extendsName &&
            (lc === 'string' || lc === 'int' || lc === 'double' || lc === 'float' || lc === 'character')
          ) {
            extendsName = p;
          } else {
            if (!implementsArr) implementsArr = [];
            implementsArr.push(p);
          }
        }
      }

      const endLine = findBlockEnd(lines, i);
      const bodyLines = lines.slice(i + 1, endLine);

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      classes.push({
        name,
        extends: extendsName,
        implements: implementsArr,
        methods: extractSwiftMethods(bodyLines),
        properties: extractSwiftProperties(bodyLines),
        exported: isExported(vis),
        decorators,
        loc: endLine - i + 1,
      });

      i = endLine;
      continue;
    }

    // ─── Struct ───────────────────────────────────────────
    const structMatch = trimmed.match(STRUCT_RE);
    if (structMatch) {
      const vis = parseVisibility(structMatch[1]);
      const name = structMatch[2]!;
      const conformsStr = structMatch[3];
      const conformsArr = conformsStr
        ? splitTopLevel(conformsStr)
        : undefined;

      const endLine = findBlockEnd(lines, i);
      const bodyLines = lines.slice(i + 1, endLine);

      pendingAnnotations = [];

      structs.push({
        name,
        fields: extractSwiftProperties(bodyLines),
        methods: extractSwiftMethods(bodyLines),
        exported: isExported(vis),
        embeds: conformsArr,
      });

      i = endLine;
      continue;
    }

    // ─── Class ────────────────────────────────────────────
    const classMatch = trimmed.match(CLASS_RE);
    if (classMatch) {
      const vis = parseVisibility(classMatch[1]);
      const name = classMatch[2]!;
      const superStr = classMatch[3];

      let extendsName: string | undefined;
      let implementsArr: string[] | undefined;

      if (superStr) {
        const parts = splitTopLevel(superStr);
        // First part is typically the superclass, rest are protocols
        if (parts.length > 0) {
          extendsName = parts[0];
          if (parts.length > 1) {
            implementsArr = parts.slice(1);
          }
        }
      }

      const endLine = findBlockEnd(lines, i);
      const bodyLines = lines.slice(i + 1, endLine);

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      classes.push({
        name,
        extends: extendsName,
        implements: implementsArr,
        methods: extractSwiftMethods(bodyLines),
        properties: extractSwiftProperties(bodyLines),
        exported: isExported(vis),
        decorators,
        loc: endLine - i + 1,
      });

      i = endLine;
      continue;
    }

    // ─── Top-level init ───────────────────────────────────
    const topInitMatch = trimmed.match(INIT_RE);
    if (topInitMatch) {
      const vis = parseVisibility(topInitMatch[1]);
      const paramsStr = topInitMatch[2] ?? '';
      const hasBody = trimmed.includes('{');
      const endLine = hasBody ? findBlockEnd(lines, i) : i;

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      functions.push({
        name: 'init',
        params: parseSwiftParams(paramsStr),
        returnType: '',
        exported: isExported(vis),
        scope: mapScope(vis),
        loc: hasBody ? endLine - i + 1 : 1,
        decorators,
      });

      if (hasBody) i = endLine;
      continue;
    }

    // ─── Top-level function ───────────────────────────────
    const funcMatch = trimmed.match(TOP_FUNC_RE);
    if (funcMatch) {
      const vis = parseVisibility(funcMatch[1]);
      const isStatic =
        trimmed.includes('static ') || /\bclass\s+func\b/.test(trimmed);
      const isMutating = trimmed.includes('mutating');
      const rawName = funcMatch[2]!;
      const name = isMutating ? `mutating ${rawName}` : rawName;
      const paramsStr = funcMatch[3] ?? '';
      const rest = funcMatch[4] ?? '';
      const hasBody = trimmed.includes('{');
      const endLine = hasBody ? findBlockEnd(lines, i) : i;

      const decorators =
        pendingAnnotations.length > 0 ? [...pendingAnnotations] : undefined;
      pendingAnnotations = [];

      functions.push({
        name,
        params: parseSwiftParams(paramsStr),
        returnType: parseSwiftReturnType(rest),
        exported: isExported(vis),
        static: isStatic,
        scope: mapScope(vis),
        loc: hasBody ? endLine - i + 1 : 1,
        decorators,
      });

      if (hasBody) i = endLine;
      continue;
    }

    // ─── Top-level let/var ────────────────────────────────
    const constMatch = trimmed.match(CONST_RE);
    if (constMatch) {
      const vis = parseVisibility(constMatch[1]);
      const type = constMatch[4] ?? 'unknown';
      constants.push({
        name: constMatch[3]!,
        type: truncateType(simplifyType(type)),
        exported: isExported(vis),
      });
      pendingAnnotations = [];
      continue;
    }

    // Reset annotations if nothing matched
    pendingAnnotations = [];
  }

  return {
    path: filePath,
    language: 'swift',
    loc: countLoc(content),
    estimatedTokens: estimateTokens(content, 'swift'),
    imports,
    exports: [],
    functions,
    classes,
    interfaces,
    types,
    enums: [],
    constants,
    structs: structs.length > 0 ? structs : undefined,
  };
}

// ─── Plugin Factory ──────────────────────────────────────────────

const swiftParser: LanguageParser = {
  name: 'swift',
  extensions: ['.swift'],
  parse: (content, filePath) =>
    content.includes('`') ? unmaskBacktickBraces(parseSwift(content, filePath)) : parseSwift(content, filePath),
};

/**
 * Create the Swift language parser plugin.
 */
export function createSwiftParserPlugin(): CodemapPlugin {
  return {
    name: 'swift-parser',
    version: '1.0.0',
    install(kernel) {
      kernel.registerParser(swiftParser);
    },
  };
}

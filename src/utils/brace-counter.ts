/**
 * Brace/parenthesis counting for multi-line construct detection.
 *
 * Tracks depth of braces, brackets, and parentheses to determine
 * scope boundaries for classes, functions, and interfaces.
 * @module
 */

/** Counter state for brace tracking */
export interface BraceState {
  braces: number; // { }
  parens: number; // ( )
  brackets: number; // [ ]
}

/**
 * Create a fresh brace counter state.
 *
 * @returns New zero-initialized BraceState
 *
 * @example
 * ```typescript
 * const state = createBraceState();
 * updateBraceState(state, '{');
 * console.log(state.braces); // 1
 * ```
 */
export function createBraceState(): BraceState {
  return { braces: 0, parens: 0, brackets: 0 };
}

/**
 * Update brace state for a single character.
 *
 * @param state - Mutable brace state to update
 * @param ch - Character to process
 */
export function updateBraceState(state: BraceState, ch: string): void {
  switch (ch) {
    case '{':
      state.braces++;
      break;
    case '}':
      state.braces--;
      break;
    case '(':
      state.parens++;
      break;
    case ')':
      state.parens--;
      break;
    case '[':
      state.brackets++;
      break;
    case ']':
      state.brackets--;
      break;
  }
}

/**
 * Count brace depth changes in a line of code.
 * Returns the net change in brace depth.
 *
 * @param line - Line of code (should be comment-stripped)
 * @returns Net brace depth change (positive = more opens, negative = more closes)
 *
 * @example
 * ```typescript
 * countBraceDepth('class Foo {'); // 1
 * countBraceDepth('}');          // -1
 * countBraceDepth('{ a: { b } }'); // 0
 * ```
 */
export function countBraceDepth(line: string): number {
  let depth = 0;
  for (const ch of line) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
  }
  return depth;
}

/**
 * Count parenthesis depth changes in a line of code.
 *
 * @param line - Line of code
 * @returns Net paren depth change
 */
export function countParenDepth(line: string): number {
  let depth = 0;
  for (const ch of line) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
  }
  return depth;
}

/**
 * Find the end line of a block that starts at startLine.
 * Tracks brace depth to find matching closing brace.
 *
 * @param lines - Array of source code lines (comment-stripped)
 * @param startLine - Zero-based line index where the block starts
 * @returns Zero-based line index of the closing brace, or last line if unmatched
 *
 * @example
 * ```typescript
 * const lines = ['class Foo {', '  method() {}', '}'];
 * findBlockEnd(lines, 0); // 2
 * ```
 */
export function findBlockEnd(lines: readonly string[], startLine: number): number {
  let depth = 0;
  let foundOpen = false;

  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i]!;
    for (const ch of line) {
      if (ch === '{') {
        depth++;
        foundOpen = true;
      } else if (ch === '}') {
        depth--;
        if (foundOpen && depth === 0) {
          return i;
        }
      }
    }
  }

  return lines.length - 1;
}

/**
 * Extract content between matching braces starting from a position in text.
 *
 * @param text - Source text
 * @param startPos - Position of the opening brace
 * @returns Content between braces (excluding the braces themselves), or empty string
 */
export function extractBraceContent(text: string, startPos: number): string {
  if (text[startPos] !== '{') return '';

  let depth = 0;
  let i = startPos;

  while (i < text.length) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) {
        return text.slice(startPos + 1, i);
      }
    }
    i++;
  }

  return text.slice(startPos + 1);
}

/**
 * Check if a line contains only a closing brace (with optional whitespace).
 *
 * @param line - Line to check
 * @returns True if line is just a closing brace
 */
export function isClosingBraceLine(line: string): boolean {
  return /^\s*\}\s*;?\s*$/.test(line);
}

/** Previous-line endings after which a `{` line opens a bare block, not a declaration body. */
const NO_JOIN_ENDINGS = new Set([';', '{', '}', ',']);

/** A header line ending like this continues on the next line (`class A :`, `f(a,`). */
const CONTINUES_NEXT = /(?:[,([<:]|->|\b(?:extends|implements|permits|throws|where|with))$/;

/** A header line starting like this continues the previous line (`extends B`, `) : Base()`). */
const CONTINUES_PREVIOUS =
  /^(?:[,)\]>:]|->|(?:extends|implements|permits|throws|rethrows|where)\b|with\s+\w)/;

/**
 * A continuation line that makes a K&R header (`{` on its last line) a
 * declaration header worth joining: `extends B`, `implements C {`, `: Base,`.
 */
const HERITAGE_LINE =
  /^(?:(?:extends|implements|permits|throws|rethrows|where)\b|with\s+\w|:(?!:))/;

/**
 * Whether joined K&R header lines form one complete header: brackets balanced
 * and exactly one more `{` than `}` (its body), so the tail of a parameter
 * list (`  'a': b,` / `}: Props) {`) is never taken for a header.
 */
function isWholeHeader(text: string): boolean {
  let braces = 0;
  for (const ch of text) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
  }
  return unclosed(text) === 0 && braces === 1;
}

/** First line of a type declaration whose heritage may follow on later lines. */
const TYPE_DECLARATION =
  /\b(?:class|interface|struct|record|enum|object|protocol|extension|trait|impl|mixin)\b/;

/**
 * Whether K&R lines `start..i` are one declaration header to join: a type
 * declaration continued by `extends` / `implements` / `: Base` lines, or
 * any header continued by `throws` / `where`. Object literals with quoted
 * keys (`  'a': b,` once strings are blanked) never qualify.
 */
function isKrHeader(parts: readonly string[]): boolean {
  const rest = parts.slice(1);
  const heritage = TYPE_DECLARATION.test(parts[0]!) && rest.some((l) => HERITAGE_LINE.test(l));
  const clause = rest.some((l) => /^(?:throws|rethrows|where)\b/.test(l));
  return (heritage || clause) && isWholeHeader(parts.join(' '));
}

/** Rust `impl<T> Trait` + `for Type` on the next line. */
const RUST_IMPL = /^(?:pub(?:\([^)]*\))?\s+)?(?:unsafe\s+)?impl\b/;

/** How many lines a declaration header may span. */
const MAX_HEADER_LINES = 30;

/** Net count of closing minus opening parentheses/brackets. */
function unclosed(line: string): number {
  let n = 0;
  for (const ch of line) {
    if (ch === '(' || ch === '[') n--;
    else if (ch === ')' || ch === ']') n++;
  }
  return n;
}

/**
 * Find the first line of a declaration header that ends on line `end`
 * (`public class A` / `extends B` / `implements C`, or a parameter list split
 * over several lines). Only lines that syntactically continue each other are
 * included, so a previous statement is never pulled in, and never a line
 * whose `(` / `[` stays unclosed (`forwardRef(` around a function).
 */
function headerStart(lines: readonly string[], end: number): number {
  let start = end;
  let open = unclosed(lines[end]!);
  for (let i = end - 1; i >= 0 && end - i < MAX_HEADER_LINES; i--) {
    const prev = lines[i]!.trim();
    if (!prev) continue;
    if (/[;{}]$/.test(prev)) break;
    const first = lines[start]!.trim();
    const continues =
      open > 0 ||
      CONTINUES_PREVIOUS.test(first) ||
      CONTINUES_NEXT.test(prev) ||
      (/^for\b/.test(first) && RUST_IMPL.test(prev));
    if (!continues || open + unclosed(prev) < 0) break;
    start = i;
    open += unclosed(prev);
  }
  return start;
}

/** Join header lines into one (`f(` + `a: T,` + `)` → `f(a: T)`). */
function joinHeader(parts: readonly string[]): string {
  let out = '';
  for (const part of parts) {
    if (!out) out = part;
    else if (/^[)\]>]/.test(part)) out = out.replace(/,$/, '') + part;
    else if (/^,/.test(part) || /[([<]$/.test(out)) out += part;
    else out += ` ${part}`;
  }
  return out;
}

/**
 * Move opening braces written on their own line (Allman style) up onto the
 * declaration header they belong to, joining a header that spans several
 * lines into its first line:
 *
 * ```
 * public class A        →   public class A extends B implements C {
 *     extends B         →
 *     implements C      →
 * {                     →
 * ```
 *
 * Line-oriented parsers match declarations such as `class A {` on one line;
 * this lets them treat both brace styles alike. The line count is preserved
 * (the joined lines become empty), so line numbers, block ends and `loc`
 * values are unchanged. Lines are expected to be comment/string-stripped.
 * A `{` following a line that ends with `;`, `{`, `}` or `,` is left alone
 * (bare blocks, initializers, list elements), except after a Rust/Kotlin/Swift
 * `where` clause (`where T: Clone,`).
 *
 * @param lines - Comment-stripped source lines
 * @returns New array with Allman braces joined onto their header lines
 *
 * @example
 * ```typescript
 * joinAllmanBraces(['class A', '{', '}']); // ['class A {', '', '}']
 * joinAllmanBraces(['class A', '  extends B', '{', '}']); // ['class A extends B {', '', '', '}']
 * ```
 */
export function joinAllmanBraces(lines: readonly string[]): string[] {
  const out = [...lines];
  let prev = -1;
  for (let i = 0; i < out.length; i++) {
    const trimmed = out[i]!.trim();
    if (!trimmed) continue;
    if (!trimmed.startsWith('{') && /\{\s*\}?$/.test(trimmed)) {
      // K&R header spanning several lines: `class A` / `extends B` / `implements C {`
      const start = headerStart(out, i);
      const parts = out
        .slice(start, i + 1)
        .map((l) => l.trim())
        .filter(Boolean);
      if (start < i && isKrHeader(parts)) {
        const indent = /^\s*/.exec(out[start]!)![0];
        out[start] = `${indent}${joinHeader(parts)}`;
        for (let j = start + 1; j <= i; j++) out[j] = '';
        prev = start;
        continue;
      }
    }
    if (trimmed.startsWith('{') && prev >= 0) {
      const header = out[prev]!.trimEnd();
      const last = header[header.length - 1]!;
      let start = -1;
      if (!NO_JOIN_ENDINGS.has(last)) {
        // A `{` inside an open `(` (a destructured parameter) is not a body:
        // only the line before it is joined, as before multi-line support
        start = unclosed(header) < 0 ? prev : headerStart(out, prev);
      } else if (last === ',') {
        start = headerStart(out, prev); // joined only after a `where` clause
      }
      const parts =
        start >= 0
          ? out
              .slice(start, prev + 1)
              .map((l) => l.trim())
              .filter(Boolean)
          : [];
      if (start >= 0 && (last !== ',' || parts.some((l) => /^where\b/.test(l)))) {
        const indent = /^\s*/.exec(out[start]!)![0];
        out[start] = `${indent}${joinHeader(parts)} ${trimmed}`;
        for (let j = start + 1; j <= i; j++) out[j] = '';
        continue;
      }
    }
    prev = i;
  }
  return out;
}

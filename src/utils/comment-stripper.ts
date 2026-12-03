/**
 * Strip comments and string literals from source code to prevent false regex matches.
 *
 * Replaces content with whitespace to preserve line numbers and character positions.
 * @module
 */

/**
 * Strip single-line comments, block comments, and string literals from source code.
 * Preserves line structure by replacing content with spaces (keeps newlines intact).
 *
 * @param content - Raw source code
 * @param language - Language identifier for language-specific comment syntax
 * @param stringSpans - When given, receives the `[start, end)` offsets of every
 *   blanked double-quoted, single-quoted and (TS/JS) template string, quotes
 *   included
 * @returns Source with comments and strings replaced by spaces
 *
 * @example
 * ```typescript
 * const stripped = stripComments('const x = "hello"; // comment', 'typescript');
 * // 'const x =         ;           '
 * ```
 */
/** Languages whose `"""` (and for Dart `'''`) strings span multiple lines. */
const TRIPLE_QUOTE_LANGUAGES = new Set(['kotlin', 'swift', 'dart', 'java', 'csharp']);

/**
 * Blank out a backslash escape starting at `i`, keeping an escaped newline
 * (line continuation, LF or CRLF) as a newline so line numbers stay aligned
 * with the original source. The result has one character per consumed source
 * character, so callers advance by its length.
 */
function blankEscape(content: string, i: number): string {
  const next = content[i + 1];
  if (next === undefined) return ' ';
  if (next === '\r' && content[i + 2] === '\n') return '  \n';
  return next === '\n' ? ' \n' : '  ';
}

/**
 * Decide whether a `/` at the current position starts a JS/TS regex literal,
 * based on the last significant character already emitted.
 */
function canStartRegex(result: string): boolean {
  let j = result.length - 1;
  while (j >= 0 && (result[j] === ' ' || result[j] === '\t' || result[j] === '\r')) j--;
  if (j < 0) return true;
  const prev = result[j]!;
  if (prev === '\n') return true;
  // '<', '>' and '}' are excluded on purpose: in JSX they precede text such as
  // `</div>` or `{a}/{b}`, where a slash is never a regex.
  if ('(,=:[!&|?{;+-*%~^'.includes(prev)) return true;
  // Keywords after which an expression (and so a regex) may follow
  const wordMatch =
    /(?:^|[^\w$])(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/.exec(
      result.slice(Math.max(0, j - 11), j + 1)
    );
  return wordMatch !== null;
}

/**
 * Find the end (index after the closing `/` and flags) of a regex literal that
 * starts at `start`, or -1 if there is no closing slash on the same line.
 */
function findRegexEnd(content: string, start: number): number {
  let i = start + 1;
  let inClass = false;
  while (i < content.length) {
    const c = content[i]!;
    if (c === '\n') return -1;
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
    } else if (c === '[') {
      inClass = true;
    } else if (c === '/') {
      i++;
      while (i < content.length && /[a-z]/i.test(content[i]!)) i++;
      return i;
    }
    i++;
  }
  return -1;
}

export function stripComments(
  content: string,
  language: string,
  stringSpans?: Array<[number, number]>
): string {
  if (language === 'python') {
    return stripPythonComments(content);
  }
  if (language === 'ruby') {
    return stripRubyComments(content);
  }

  let result = '';
  let i = 0;
  const len = content.length;

  while (i < len) {
    const ch = content[i]!;
    const next = i + 1 < len ? content[i + 1] : '';

    // Single-line comment: // (most languages) or # (python/shell in strings)
    if (ch === '/' && next === '/') {
      while (i < len && content[i] !== '\n') {
        result += ' ';
        i++;
      }
      continue;
    }

    // Block comment: /* ... */
    if (ch === '/' && next === '*') {
      result += '  ';
      i += 2;
      while (i < len) {
        if (content[i] === '*' && i + 1 < len && content[i + 1] === '/') {
          result += '  ';
          i += 2;
          break;
        }
        result += content[i] === '\n' ? '\n' : ' ';
        i++;
      }
      continue;
    }

    // PHP single-line comment: #
    if (ch === '#' && (language === 'php' || language === 'python')) {
      while (i < len && content[i] !== '\n') {
        result += ' ';
        i++;
      }
      continue;
    }

    // Rust line doc comments are handled by // above
    // C# XML doc comments are handled by // above

    // Regex literals (TS/JS): /["'`]/, /\/*$/ … must not open strings or comments
    if (
      ch === '/' &&
      (language === 'typescript' || language === 'javascript') &&
      canStartRegex(result)
    ) {
      const end = findRegexEnd(content, i);
      if (end !== -1) {
        result += ' '.repeat(end - i);
        i = end;
        continue;
      }
    }

    // Multi-line triple-quoted strings: Kotlin/Swift/Java text blocks/C# raw
    // strings ("""…""") and Dart ('''…''' as well)
    if (
      (ch === '"' || (ch === "'" && language === 'dart')) &&
      TRIPLE_QUOTE_LANGUAGES.has(language) &&
      content[i + 1] === ch &&
      content[i + 2] === ch
    ) {
      // C# raw strings may open with more than three quotes and then close
      // only on the same number of quotes.
      let run = 3;
      if (language === 'csharp') {
        while (content[i + run] === ch) run++;
      }
      const close = ch.repeat(run);
      result += ' '.repeat(run);
      i += run;
      while (i < len && content.slice(i, i + run) !== close) {
        if (content[i] === '\\' && language !== 'csharp') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        result += content[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < len) {
        // Swallow any extra closing quotes (C# raw strings may use more than three)
        while (i < len && content[i] === ch) {
          result += ' ';
          i++;
        }
      }
      continue;
    }

    // Template literals (backtick strings for TS/JS)
    if (ch === '`' && (language === 'typescript' || language === 'javascript')) {
      const start = i;
      result += ' ';
      i++;
      let depth = 0;
      while (i < len) {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (content[i] === '$' && i + 1 < len && content[i + 1] === '{') {
          depth++;
          result += '  ';
          i += 2;
          continue;
        }
        if (content[i] === '}' && depth > 0) {
          depth--;
          result += ' ';
          i++;
          continue;
        }
        if (content[i] === '`' && depth === 0) {
          result += ' ';
          i++;
          break;
        }
        result += content[i] === '\n' ? '\n' : ' ';
        i++;
      }
      stringSpans?.push([start, i]);
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      const start = i;
      result += ' ';
      i++;
      while (i < len && content[i] !== '"') {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (content[i] === '\n') {
          // Unterminated string at end of line — stop
          break;
        }
        result += ' ';
        i++;
      }
      if (i < len && content[i] === '"') {
        result += ' ';
        i++;
      }
      stringSpans?.push([start, i]);
      continue;
    }

    // Single-quoted string (but not Rust lifetime params like 'a)
    if (ch === "'") {
      // In Rust, 'a is a lifetime, not a string. Only treat 'X' (char literal) as string.
      if (language === 'rust') {
        // Rust char literal: 'x' or '\n' (exactly one char or escape + char between quotes)
        if (i + 2 < len && content[i + 1] === '\\' && i + 3 < len && content[i + 3] === "'") {
          result += '    ';
          i += 4;
          continue;
        }
        if (i + 2 < len && content[i + 2] === "'") {
          result += '   ';
          i += 3;
          continue;
        }
        // Otherwise it's a lifetime — keep it
        result += ch;
        i++;
        continue;
      }
      const start = i;
      result += ' ';
      i++;
      while (i < len && content[i] !== "'") {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (content[i] === '\n') {
          break;
        }
        result += ' ';
        i++;
      }
      if (i < len && content[i] === "'") {
        result += ' ';
        i++;
      }
      stringSpans?.push([start, i]);
      continue;
    }

    // Kotlin/Swift backtick-quoted identifiers (`doesn't crash`, `default`):
    // code, kept as written; quotes inside them do not open strings
    if (ch === '`' && (language === 'kotlin' || language === 'swift')) {
      const close = content.indexOf('`', i + 1);
      const eol = content.indexOf('\n', i + 1);
      if (close !== -1 && (eol === -1 || close < eol)) {
        result += content.slice(i, close + 1);
        i = close + 1;
        continue;
      }
    }

    // Go raw strings: `...`
    if (ch === '`' && language === 'go') {
      result += ' ';
      i++;
      while (i < len && content[i] !== '`') {
        result += content[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < len) {
        result += ' ';
        i++;
      }
      continue;
    }

    // Rust raw strings: r"..." or r#"..."#
    if (
      ch === 'r' &&
      language === 'rust' &&
      i + 1 < len &&
      (content[i + 1] === '"' || content[i + 1] === '#')
    ) {
      let hashes = 0;
      let j = i + 1;
      while (j < len && content[j] === '#') {
        hashes++;
        j++;
      }
      if (j < len && content[j] === '"') {
        // Found r#..."..."# pattern
        const closePattern = '"' + '#'.repeat(hashes);
        result += ' '.repeat(j - i + 1);
        i = j + 1;
        while (i < len) {
          const remaining = content.slice(i, i + closePattern.length);
          if (remaining === closePattern) {
            result += ' '.repeat(closePattern.length);
            i += closePattern.length;
            break;
          }
          result += content[i] === '\n' ? '\n' : ' ';
          i++;
        }
        continue;
      }
    }

    result += ch;
    i++;
  }

  return result;
}

/**
 * Strip Python comments and string literals.
 * Handles # comments, triple-quoted strings (""" and '''), and regular strings.
 */
function stripPythonComments(content: string): string {
  let result = '';
  let i = 0;
  const len = content.length;

  while (i < len) {
    const ch = content[i]!;

    // Triple-quoted strings
    if (
      (ch === '"' || ch === "'") &&
      i + 2 < len &&
      content[i + 1] === ch &&
      content[i + 2] === ch
    ) {
      const quote = ch;
      result += '   ';
      i += 3;
      while (i < len) {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (
          content[i] === quote &&
          i + 2 < len &&
          content[i + 1] === quote &&
          content[i + 2] === quote
        ) {
          result += '   ';
          i += 3;
          break;
        }
        result += content[i] === '\n' ? '\n' : ' ';
        i++;
      }
      continue;
    }

    // # comment
    if (ch === '#') {
      while (i < len && content[i] !== '\n') {
        result += ' ';
        i++;
      }
      continue;
    }

    // Regular strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      result += ' ';
      i++;
      while (i < len && content[i] !== quote) {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (content[i] === '\n') {
          break;
        }
        result += ' ';
        i++;
      }
      if (i < len && content[i] === quote) {
        result += ' ';
        i++;
      }
      continue;
    }

    result += ch;
    i++;
  }

  return result;
}

/** Keywords after which a Ruby expression (and so a regex or %-literal) may start */
const RUBY_EXPR_KEYWORD =
  /(?:^|[^\w\u0080-\u{10FFFF}])(?:if|unless|when|while|until|and|or|not|return|then|elsif|case|in)$/u;

/**
 * Where a Ruby `/` or `%` at the current position sits: `'expr'` when an
 * expression may start there (after an operator, `(`, `,`, a keyword or at
 * the start of a line), `'arg'` after a method name and a space (`split /,/`),
 * otherwise null (an operator: `a / b`, `n % 2`).
 */
function rubyLiteralContext(result: string): 'expr' | 'arg' | null {
  let j = result.length - 1;
  while (j >= 0 && (result[j] === ' ' || result[j] === '\t' || result[j] === '\r')) j--;
  if (j < 0 || result[j] === '\n') return 'expr';
  const prev = result[j]!;
  if ('(,=:[!&|?{;+-*%~^<>'.includes(prev)) return 'expr';
  const tail = result.slice(Math.max(0, j - 7), j + 1);
  if (RUBY_EXPR_KEYWORD.test(tail)) return 'expr';
  if (j < result.length - 1 && /[\w\u0080-\u{10FFFF}?!]/u.test(prev)) return 'arg';
  return null;
}

const RUBY_BRACKETS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}', '<': '>' };

/**
 * End (index after the closing delimiter and any flags) of a Ruby regex or
 * %-literal whose body starts at `start` and closes with `close` (`open` nests
 * for bracket delimiters), or -1 when it never closes.
 */
function rubyLiteralEnd(content: string, start: number, open: string, close: string): number {
  let depth = 1;
  let i = start;
  while (i < content.length) {
    const c = content[i]!;
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '#' && content[i + 1] === '{' && open !== '{') {
      // interpolation: skip to its closing brace
      let d = 0;
      while (i < content.length) {
        if (content[i] === '{') d++;
        else if (content[i] === '}' && --d === 0) break;
        i++;
      }
      i++;
      continue;
    }
    if (c === open && open !== close) depth++;
    else if (c === close && --depth === 0) {
      i++;
      while (i < content.length && /[a-z]/.test(content[i]!)) i++;
      return i;
    }
    i++;
  }
  return -1;
}

/** Blank `content[from, to)` keeping newlines. */
function blankRange(content: string, from: number, to: number): string {
  let out = '';
  for (let k = from; k < to; k++) out += content[k] === '\n' ? '\n' : ' ';
  return out;
}

/** Heredoc opener: `<<~ID`, `<<-ID`, `<<ID`, with optional quotes around ID */
const RUBY_HEREDOC = /<<([~-]?)(?:(["'`])([^"'`\n]+)\2|([A-Za-z_][\w]*))/y;

/** Whether a heredoc terminator line for `id` follows position `from` (else `<<` is an operator). */
function hasHeredocTerminator(
  content: string,
  from: number,
  id: string,
  indented: boolean
): boolean {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${indented ? '[ \\t]*' : ''}${escaped}\\r?$`, 'gm');
  re.lastIndex = from;
  return re.test(content);
}

/**
 * Strip Ruby comments and literals: # comments, =begin...=end block
 * comments, strings, heredoc bodies, regex literals and %-literals
 * (`%r{…}`, `%w[…]`, `%q(…)`, …).
 */
function stripRubyComments(content: string): string {
  let result = '';
  let i = 0;
  const len = content.length;
  // Heredocs opened on the current line; their bodies start on the next one
  let heredocs: { id: string; indented: boolean }[] = [];

  while (i < len) {
    const ch = content[i]!;

    // Heredoc bodies follow the line that opened them, in order
    if (ch === '\n' && heredocs.length > 0) {
      result += '\n';
      i++;
      for (const { id, indented } of heredocs) {
        while (i < len) {
          const eol = content.indexOf('\n', i);
          const lineEnd = eol === -1 ? len : eol;
          const line = content.slice(i, lineEnd).replace(/\r$/, '');
          result += blankRange(content, i, lineEnd);
          i = lineEnd;
          const done = (indented ? line.trim() : line) === id;
          if (i < len) {
            result += '\n';
            i++;
          }
          if (done) break;
        }
      }
      heredocs = [];
      continue;
    }

    if (ch === '<' && content[i + 1] === '<') {
      RUBY_HEREDOC.lastIndex = i;
      const m = RUBY_HEREDOC.exec(content);
      const before = i > 0 ? content[i - 1]! : '\n';
      const bare = m && !m[1] && !m[2];
      const id = m ? (m[3] ?? m[4]!) : '';
      const indented = !!m && m[1] !== '';
      if (
        m &&
        !/[\w\u0080-\u{10FFFF})\]]/u.test(before) &&
        (!bare || /^[A-Z_]/.test(id)) &&
        hasHeredocTerminator(content, i, id, indented)
      ) {
        heredocs.push({ id, indented });
        result += m[0];
        i += m[0].length;
        continue;
      }
    }

    // Regex literal: /…/flags
    if (ch === '/') {
      const ctx = rubyLiteralContext(result);
      const next = content[i + 1] ?? '';
      if (ctx === 'expr' || (ctx === 'arg' && next !== ' ' && next !== '=')) {
        const end = rubyLiteralEnd(content, i + 1, '/', '/');
        if (end !== -1) {
          result += blankRange(content, i, end);
          i = end;
          continue;
        }
      }
    }

    // %-literals: %r{…}, %w[…], %i(…), %q<…>, %Q|…|, %(…)
    if (ch === '%') {
      const m = /^%([qQwWiIrsx]?)([^\w\s])/.exec(content.slice(i, i + 3));
      const ctx = rubyLiteralContext(result);
      if (m && (ctx === 'expr' || (ctx === 'arg' && (m[1] || m[2]! in RUBY_BRACKETS)))) {
        const open = m[2]!;
        const close = RUBY_BRACKETS[open] ?? open;
        const end = rubyLiteralEnd(content, i + m[0].length, open, close);
        if (end !== -1) {
          result += blankRange(content, i, end);
          i = end;
          continue;
        }
      }
    }

    // =begin...=end block comment (must be at start of line)
    if (
      ch === '=' &&
      (i === 0 || content[i - 1] === '\n') &&
      content.slice(i, i + 6) === '=begin'
    ) {
      while (i < len) {
        if (content[i] === '\n') {
          result += '\n';
          i++;
          if (content.slice(i, i + 4) === '=end') {
            while (i < len && content[i] !== '\n') {
              result += ' ';
              i++;
            }
            break;
          }
        } else {
          result += ' ';
          i++;
        }
      }
      continue;
    }

    // # comment
    if (ch === '#') {
      while (i < len && content[i] !== '\n') {
        result += ' ';
        i++;
      }
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      result += ' ';
      i++;
      while (i < len && content[i] !== '"') {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (content[i] === '\n') break;
        result += ' ';
        i++;
      }
      if (i < len && content[i] === '"') {
        result += ' ';
        i++;
      }
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      result += ' ';
      i++;
      while (i < len && content[i] !== "'") {
        if (content[i] === '\\') {
          const escaped = blankEscape(content, i);
          result += escaped;
          i += escaped.length;
          continue;
        }
        if (content[i] === '\n') break;
        result += ' ';
        i++;
      }
      if (i < len && content[i] === "'") {
        result += ' ';
        i++;
      }
      continue;
    }

    result += ch;
    i++;
  }

  return result;
}

/** Stand-ins for `{` / `}` inside Kotlin/Swift backtick-quoted names (private-use characters). */
const MASKED_OPEN = '';
const MASKED_CLOSE = '';

/**
 * Replace `{` and `}` inside backtick-quoted names (`` `returns { when open` ``)
 * of comment/string-stripped Kotlin or Swift source, so brace counting does
 * not take them for blocks. {@link unmaskBacktickBraces} restores them.
 *
 * @param stripped - Output of {@link stripComments} for Kotlin or Swift
 * @returns The same text with braces inside backtick names masked
 */
export function maskBacktickBraces(stripped: string): string {
  if (!stripped.includes('`')) return stripped;
  return stripped.replace(/`[^`\n]*`/g, (name) =>
    name.replace(/\{/g, MASKED_OPEN).replace(/\}/g, MASKED_CLOSE)
  );
}

/**
 * Restore braces masked by {@link maskBacktickBraces} in every string of a
 * parse result.
 *
 * @param value - Parse result (plain objects, arrays and strings)
 * @returns A copy with the original braces back in names
 */
export function unmaskBacktickBraces<T>(value: T): T {
  if (typeof value === 'string') {
    return (
      value.includes(MASKED_OPEN) || value.includes(MASKED_CLOSE)
        ? value.replace(//g, '{').replace(//g, '}')
        : value
    ) as T;
  }
  if (Array.isArray(value)) return value.map((v: unknown) => unmaskBacktickBraces(v)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = unmaskBacktickBraces(v);
    return out as T;
  }
  return value;
}

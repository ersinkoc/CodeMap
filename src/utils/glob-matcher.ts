/**
 * Gitignore-compatible glob matching for file path filtering.
 *
 * Supports: *, **, ?, [abc], negation (!), directory markers (/)
 * @module
 */

import { ConfigError } from '../errors.js';

/**
 * Whether a pattern is anchored to the directory of its ignore file
 * (gitignore): it starts with `/` or has a `/` before its last character.
 * Only slash-free patterns (`dist`, `*.log`, `build/`) match at any depth.
 *
 * @param pattern - Gitignore-style glob pattern (without `!`)
 * @returns True if the pattern only matches relative to its base directory
 */
export function isAnchoredPattern(pattern: string): boolean {
  return pattern.replace(/\/+$/, '').includes('/');
}

/**
 * Convert a gitignore-style glob pattern to a RegExp.
 *
 * @param pattern - Gitignore-style glob pattern
 * @returns Compiled RegExp for matching
 * @throws {ConfigError} If the pattern does not compile (e.g. `foo[\`)
 *
 * @example
 * ```typescript
 * const re = globToRegex('*.test.ts');
 * re.test('foo.test.ts'); // true
 * re.test('foo.ts');      // false
 * ```
 */
export function globToRegex(pattern: string): RegExp {
  let p = pattern;

  // A leading or middle slash anchors the pattern to the scan root (gitignore
  // semantics); `**/x` stays matchable at any depth through its `**/`.
  const anchored = isAnchoredPattern(p);
  if (p.startsWith('/')) {
    p = p.replace(/^\/+/, '');
  }

  // Remove trailing slash (directory indicator) - we match paths without trailing slash
  if (p.endsWith('/')) {
    p = p.slice(0, -1);
  }

  let regex = '';
  let i = 0;

  while (i < p.length) {
    const ch = p[i]!;

    if (ch === '*') {
      if (p[i + 1] === '*') {
        if (p[i + 2] === '/') {
          // **/ matches zero or more directories
          regex += '(?:.+/)?';
          i += 3;
        } else {
          // ** at end matches everything
          regex += '.*';
          i += 2;
        }
      } else {
        // * matches anything except /
        regex += '[^/]*';
        i++;
      }
    } else if (ch === '?') {
      regex += '[^/]';
      i++;
    } else if (ch === '[') {
      // Character class
      let cls = '[';
      i++;
      if (i < p.length && p[i] === '!') {
        cls += '^';
        i++;
      }
      while (i < p.length && p[i] !== ']') {
        cls += p[i];
        i++;
      }
      cls += ']';
      regex += cls;
      i++; // skip ]
    } else if (ch === '.') {
      regex += '\\.';
      i++;
    } else if (ch === '/' || ch === '\\') {
      regex += '[/\\\\]';
      i++;
    } else if ('+(){}|^$'.includes(ch)) {
      regex += '\\' + ch;
      i++;
    } else {
      regex += ch;
      i++;
    }
  }

  try {
    return new RegExp((anchored ? '^' : '^(?:.*[/\\\\])?') + regex + '$', 'i');
  } catch (err) {
    throw new ConfigError(`Invalid ignore pattern "${pattern}": ${(err as Error).message}`, {
      pattern,
    });
  }
}

/**
 * Check if a file path matches a glob pattern.
 *
 * @param filePath - File path to test (forward slashes)
 * @param pattern - Gitignore-style glob pattern
 * @returns True if path matches pattern
 *
 * @example
 * ```typescript
 * matchGlob('src/utils/helper.test.ts', '*.test.ts');  // true
 * matchGlob('src/utils/helper.ts', '*.test.ts');       // false
 * matchGlob('node_modules/foo/bar.js', 'node_modules'); // true
 * ```
 */
/** Cache compiled regexes to avoid recompiling for every file path */
const regexCache = new Map<string, RegExp>();

function getCachedRegex(pattern: string): RegExp {
  let re = regexCache.get(pattern);
  if (!re) {
    re = globToRegex(pattern);
    regexCache.set(pattern, re);
  }
  return re;
}

export function matchGlob(filePath: string, pattern: string): boolean {
  const normalized = filePath.replace(/\\/g, '/');
  const re = getCachedRegex(pattern);
  if (re.test(normalized)) return true;

  // For bare directory patterns (no glob characters), also match if the path
  // contains the pattern as a directory component (e.g., 'node_modules' matches
  // 'node_modules/foo/bar.js' or 'src/node_modules/pkg/index.js').
  if (!/[*?[\]]/.test(pattern)) {
    const clean = pattern.replace(/\/$/, '');
    if (isAnchoredPattern(clean)) {
      // Anchored: only the path itself or anything below it, from the root.
      const anchoredPath = clean.replace(/^\/+/, '');
      return normalized === anchoredPath || normalized.startsWith(anchoredPath + '/');
    }
    if (
      normalized === clean ||
      normalized.startsWith(clean + '/') ||
      normalized.includes('/' + clean + '/') ||
      normalized.endsWith('/' + clean)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Check if a file path should be ignored based on a list of patterns.
 * Supports negation patterns (starting with !).
 *
 * @param filePath - File path to test
 * @param patterns - Array of gitignore-style patterns
 * @returns True if the file should be ignored
 *
 * @example
 * ```typescript
 * const patterns = ['*.test.ts', '!important.test.ts'];
 * shouldIgnore('foo.test.ts', patterns);       // true
 * shouldIgnore('important.test.ts', patterns); // false
 * shouldIgnore('foo.ts', patterns);            // false
 * ```
 */
export function shouldIgnore(filePath: string, patterns: readonly string[]): boolean {
  let ignored = false;

  for (const pattern of patterns) {
    if (!pattern || pattern.startsWith('#')) {
      continue;
    }

    const trimmed = pattern.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('!')) {
      const negPattern = trimmed.slice(1);
      if (matchGlob(filePath, negPattern)) {
        ignored = false;
      }
    } else {
      if (matchGlob(filePath, trimmed)) {
        ignored = true;
      }
    }
  }

  return ignored;
}

/** Built-in ignore patterns that are always applied */
export const DEFAULT_IGNORE_PATTERNS: readonly string[] = [
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '.codemap',
  '__pycache__',
  '.pytest_cache',
  'target',
  'vendor',
  'bin',
  'obj',
  '.idea',
  '.vscode',
  '.DS_Store',
  'Thumbs.db',
  '*.min.js',
  '*.min.css',
  '*.map',
  '*.lock',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '*.d.ts',
  '*.test.ts',
  '*.test.tsx',
  '*.test.js',
  '*.test.jsx',
  '*.spec.ts',
  '*.spec.tsx',
  '*.spec.js',
  '*.spec.jsx',
  '*.stories.tsx',
  '*.stories.ts',
  '__tests__',
  '__mocks__',
  'tests',
  'test',
  '*.config.ts',
  '*.config.js',
  '*.config.mjs',
  '*.config.mts',
];

/**
 * File system scanner/walker with ignore pattern support.
 *
 * Walks directories iteratively (no recursion depth limit), returns files
 * matching supported language extensions and respects ignore patterns.
 * Symlinked directories are followed at most once (by real path), so
 * symlink cycles cannot produce duplicate entries or runaway walks.
 * @module
 */

import { readdirSync, statSync, readFileSync, realpathSync, type Dirent } from 'node:fs';
import { join, extname, relative, resolve, sep } from 'node:path';
import {
  shouldIgnore,
  globToRegex,
  isAnchoredPattern,
  DEFAULT_IGNORE_PATTERNS,
} from './utils/glob-matcher.js';
import { EXTENSION_LANGUAGE_MAP } from './language-map.js';

/** Source file discovered by the walker (content not loaded) */
export interface SourceFileEntry {
  /** Absolute path to file */
  readonly absolutePath: string;
  /** Relative path from scan root (always forward slashes) */
  readonly relativePath: string;
  /** Detected language */
  readonly language: string;
}

/** Scanned file entry */
export interface ScannedFile extends SourceFileEntry {
  /** File content */
  readonly content: string;
}

/** Options shared by {@link walkSourceFiles} and {@link scanDirectory} */
export interface ScanDirectoryOptions {
  readonly ignorePatterns?: readonly string[] | undefined;
  readonly languages?: readonly string[] | undefined;
  readonly changedFiles?: readonly string[] | undefined;
  /**
   * Additional extension → language mappings (e.g. from parsers registered by
   * custom plugins). Built-in extensions keep their built-in language.
   */
  readonly extraExtensions?: Readonly<Record<string, string>> | undefined;
}

/**
 * Get the language identifier for a file extension.
 *
 * @param ext - File extension (with dot)
 * @returns Language identifier or undefined
 */
export function getLanguageForExtension(ext: string): string | undefined {
  const key = ext.toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXTENSION_LANGUAGE_MAP, key)
    ? EXTENSION_LANGUAGE_MAP[key]
    : undefined;
}

/**
 * Get all supported file extensions.
 *
 * @returns Array of supported extensions
 */
export function getSupportedExtensions(): string[] {
  return Object.keys(EXTENSION_LANGUAGE_MAP);
}

function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Walk a directory and return all matching source files without reading them.
 *
 * Entries are returned sorted by relative path, independent of the file
 * system's readdir order.
 *
 * @param root - Root directory to scan
 * @param options - Scan options
 * @returns Array of source file entries
 */
export function walkSourceFiles(
  root: string,
  options: ScanDirectoryOptions = {}
): SourceFileEntry[] {
  const { ignorePatterns = [], languages, changedFiles, extraExtensions } = options;

  const allPatterns = [...DEFAULT_IGNORE_PATTERNS, ...ignorePatterns];
  const files: SourceFileEntry[] = [];
  const changedSet = changedFiles ? new Set(changedFiles.map((f) => f.replace(/\\/g, '/'))) : null;
  const visitedDirs = new Set<string>();

  const rootReal = safeRealpath(root);
  if (rootReal) visitedDirs.add(rootReal);

  // Explicit stack instead of recursion: deep trees cannot overflow the call stack.
  const stack: string[] = [root];

  while (stack.length > 0) {
    const dir = stack.pop()!;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => compareNames(a.name, b.name));

    const subdirs: string[] = [];

    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      const relPath = relative(root, fullPath).replace(/\\/g, '/');

      if (shouldIgnore(relPath, allPatterns)) {
        continue;
      }

      let isDir = entry.isDirectory();
      let isFile = entry.isFile();

      if (entry.isSymbolicLink()) {
        try {
          const st = statSync(fullPath);
          isDir = st.isDirectory();
          isFile = st.isFile();
        } catch {
          continue; // dangling link
        }
      }

      if (isDir) {
        // Follow each real directory once: protects against symlink cycles
        // (e.g. `sub/up -> ..`) and duplicate entries via aliased links.
        const real = safeRealpath(fullPath);
        if (!real || visitedDirs.has(real)) continue;
        visitedDirs.add(real);
        subdirs.push(fullPath);
      } else if (isFile) {
        const ext = extname(entry.name);
        const lang = getLanguageForExtension(ext) ?? lookupExtra(extraExtensions, ext);
        if (!lang) continue;

        // Filter by requested languages
        if (languages && !languages.includes(lang)) continue;

        // Filter by changed files (incremental mode)
        if (changedSet && !changedSet.has(relPath)) continue;

        files.push({ absolutePath: fullPath, relativePath: relPath, language: lang });
      }
    }

    // Push in reverse so the alphabetically first directory is walked first.
    for (let i = subdirs.length - 1; i >= 0; i--) {
      stack.push(subdirs[i]!);
    }
  }

  // Stable, platform-independent order (full relative path), so committed
  // maps do not churn between machines.
  files.sort((a, b) => compareNames(a.relativePath, b.relativePath));
  return files;
}

function lookupExtra(
  map: Readonly<Record<string, string>> | undefined,
  ext: string
): string | undefined {
  if (!map) return undefined;
  const key = ext.toLowerCase();
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function safeRealpath(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/**
 * Scan a directory recursively and return all matching source files with content.
 *
 * Prefer {@link walkSourceFiles} plus on-demand reads for large repositories:
 * this function holds every file's content in memory at once.
 *
 * @param root - Root directory to scan
 * @param options - Scan options
 * @returns Array of scanned file entries
 *
 * @example
 * ```typescript
 * const files = scanDirectory('./src');
 * for (const file of files) {
 *   console.log(file.relativePath, file.language);
 * }
 * ```
 */
export function scanDirectory(root: string, options: ScanDirectoryOptions = {}): ScannedFile[] {
  const files: ScannedFile[] = [];
  for (const entry of walkSourceFiles(root, options)) {
    const content = readSourceFile(entry.absolutePath);
    if (content !== null) {
      files.push({ ...entry, content });
    }
  }
  return files;
}

/**
 * Read a source file as UTF-8, returning null when it cannot be read.
 *
 * @param absolutePath - File to read
 * @returns File content or null
 */
export function readSourceFile(absolutePath: string): string | null {
  try {
    return readFileSync(absolutePath, 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Read ignore patterns from a .codemapignore file.
 *
 * @param dir - Directory containing the .codemapignore file
 * @returns Array of ignore patterns, or empty array if file doesn't exist
 */
export function readIgnoreFile(dir: string): string[] {
  const filePath = join(dir, '.codemapignore');
  try {
    const content = readFileSync(filePath, 'utf-8');
    return content
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
  } catch {
    return [];
  }
}

/**
 * Collect ignore patterns that apply to a scan of `root`.
 *
 * Reads `.codemapignore` from the project directory (`cwd`, where `codemap init`
 * creates it) when the scan root lies inside it, and from the scan root itself.
 * Anchored patterns (a leading or middle `/`, as in gitignore: `/generated`,
 * `src/generated`) from the project file are rebased onto the scan root;
 * anchored patterns that cannot match below the root are dropped.
 *
 * @param root - Directory being scanned
 * @param cwd - Project directory (default: process.cwd())
 * @returns Combined ignore patterns (project file first, then root file)
 */
export function readIgnorePatterns(root: string, cwd: string = process.cwd()): string[] {
  const absRoot = resolve(root);
  const absCwd = resolve(cwd);
  const patterns: string[] = [];

  const rel = relative(absCwd, absRoot);
  const rootInsideCwd =
    rel !== '' && !rel.startsWith('..') && !rel.startsWith(sep) && !/^[A-Za-z]:/.test(rel);

  if (rootInsideCwd) {
    const rootDirs = rel.replace(/\\/g, '/').split('/');
    for (const raw of readIgnoreFile(absCwd)) {
      const negated = raw.startsWith('!');
      const body = negated ? raw.slice(1) : raw;
      if (isAnchoredPattern(body)) {
        const rebased = rebaseAnchoredPattern(body, rootDirs);
        if (rebased !== null) patterns.push((negated ? '!' : '') + rebased);
      } else {
        patterns.push(raw);
      }
    }
  }

  patterns.push(...readIgnoreFile(absRoot));
  return patterns;
}

/**
 * Rewrite an anchored pattern relative to the project directory into one
 * relative to a scan root `rootDirs` levels below it (`src/gen/*.ts` with root
 * `src` → `/gen/*.ts`). Leading segments are matched as globs against the
 * root's directories; a `**` segment keeps the rest of the pattern matchable
 * at any depth. Returns null when the pattern cannot match below the root.
 */
function rebaseAnchoredPattern(body: string, rootDirs: readonly string[]): string | null {
  const trailing = body.endsWith('/') ? '/' : '';
  const segments = body.replace(/^\/+|\/+$/g, '').split('/');
  let k = 0;
  for (const dir of rootDirs) {
    const segment = segments[k];
    if (segment === undefined) return null; // names the root or one of its parents
    if (segment === '**') break;
    if (!globToRegex('/' + segment).test(dir)) return null;
    k++;
  }
  if (k >= segments.length) return null;
  return '/' + segments.slice(k).join('/') + trailing;
}

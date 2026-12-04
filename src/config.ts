/**
 * Configuration loader with cascade resolution.
 *
 * Priority: CLI flags > codemap.config.{ts,mts,js,mjs} > package.json#codemap > .codemaprc > defaults
 *
 * Module config files are executed, so they are only loaded by
 * {@link loadConfigAsync} (used by the CLI). The synchronous {@link loadConfig}
 * reads `.codemaprc`, `package.json#codemap` and a JSON-literal
 * `codemap.config.js`.
 * @module
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CodemapConfig, FormatType, ScanOptions } from './types.js';
import { ConfigError } from './errors.js';

/** Default configuration values */
export const DEFAULT_CONFIG: CodemapConfig = {
  root: './src',
  output: '.codemap',
  format: 'compact',
  incremental: false,
  complexity: false,
  tokenCounts: true,
  monorepo: false,
};

const VALID_FORMATS = new Set<string>(['compact', 'json', 'markdown', 'llms-txt']);
const VALID_LANGUAGES = new Set<string>([
  'typescript',
  'go',
  'python',
  'rust',
  'php',
  'java',
  'csharp',
  'kotlin',
  'swift',
  'ruby',
  'dart',
]);

/**
 * Type-safe configuration helper.
 *
 * @param config - Partial configuration to validate and type
 * @returns Validated configuration
 *
 * @example
 * ```typescript
 * // codemap.config.ts
 * import { defineConfig } from '@oxog/codemap';
 * export default defineConfig({
 *   root: './src',
 *   format: ['compact', 'json'],
 * });
 * ```
 */
export function defineConfig(config: Partial<CodemapConfig>): Partial<CodemapConfig> {
  validateConfig(config);
  return config;
}

/**
 * `config` without its `undefined` values: a key set to `undefined` (e.g.
 * `root: process.env.CODEMAP_ROOT` with the variable unset) keeps the value of
 * the lower-priority source or the default instead of erasing it.
 */
function definedOnly(config: Partial<CodemapConfig> | undefined): Partial<CodemapConfig> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config ?? {})) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}

/**
 * Load and merge configuration from all sources.
 *
 * @param cwd - Current working directory
 * @param overrides - CLI flag overrides
 * @returns Fully resolved configuration
 */
export function loadConfig(cwd: string, overrides?: Partial<CodemapConfig>): CodemapConfig {
  const rcConfig = loadRcConfig(cwd);
  const pkgConfig = loadPackageJsonConfig(cwd);
  const fileConfig = loadConfigFile(cwd);

  const merged: CodemapConfig = {
    ...DEFAULT_CONFIG,
    ...definedOnly(rcConfig),
    ...definedOnly(pkgConfig),
    ...definedOnly(fileConfig),
    ...definedOnly(overrides),
  };

  // Resolve root to absolute path
  const resolvedRoot = resolve(cwd, merged.root);

  validateConfig(merged);

  return {
    ...merged,
    root: resolvedRoot,
    output: resolve(cwd, merged.output),
  };
}

/**
 * Convert ScanOptions to a partial CodemapConfig.
 */
export function scanOptionsToConfig(root: string, options?: ScanOptions): Partial<CodemapConfig> {
  if (!options) return { root };

  return {
    root,
    ...(options.format !== undefined && { format: options.format }),
    ...(options.incremental !== undefined && { incremental: options.incremental }),
    ...(options.complexity !== undefined && { complexity: options.complexity }),
    ...(options.tokenCounts !== undefined && { tokenCounts: options.tokenCounts }),
    ...(options.monorepo !== undefined && { monorepo: options.monorepo }),
    ...(options.ignore !== undefined && { ignore: options.ignore }),
    ...(options.languages !== undefined && { languages: options.languages }),
  } satisfies Partial<CodemapConfig>;
}

/**
 * Validate configuration values.
 */
function validateConfig(config: Partial<CodemapConfig>): void {
  if (config.format !== undefined) {
    const formats = (
      Array.isArray(config.format) ? config.format : [config.format]
    ) as readonly FormatType[];
    if (formats.length === 0) {
      throw new ConfigError('At least one output format is required', {
        validFormats: [...VALID_FORMATS],
      });
    }
    for (const f of formats) {
      if (!VALID_FORMATS.has(f)) {
        throw new ConfigError(`Invalid format type: ${f}`, { validFormats: [...VALID_FORMATS] });
      }
    }
  }

  if (config.languages !== undefined) {
    for (const lang of config.languages) {
      if (!VALID_LANGUAGES.has(lang)) {
        throw new ConfigError(`Invalid language: ${lang}`, {
          validLanguages: [...VALID_LANGUAGES],
        });
      }
    }
  }
}

/**
 * Load .codemaprc (JSON format).
 */
function loadRcConfig(cwd: string): Partial<CodemapConfig> {
  const rcPath = join(cwd, '.codemaprc');
  if (!existsSync(rcPath)) return {};

  let content: string;
  try {
    content = readFileSync(rcPath, 'utf-8');
  } catch {
    return {};
  }
  try {
    const parsed = JSON.parse(content) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('expected a JSON object');
    }
    return parsed;
  } catch (err) {
    // A broken config file must not be silently replaced by defaults.
    throw new ConfigError(
      `Invalid .codemaprc: ${err instanceof Error ? err.message : String(err)}`,
      { path: rcPath }
    );
  }
}

/**
 * Load package.json#codemap field.
 */
function loadPackageJsonConfig(cwd: string): Partial<CodemapConfig> {
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) return {};

  try {
    const content = readFileSync(pkgPath, 'utf-8');
    const pkg = JSON.parse(content) as Record<string, unknown>;
    const codemapConfig = pkg['codemap'];
    if (codemapConfig && typeof codemapConfig === 'object') {
      return codemapConfig;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Load codemap.config.js (JSON-compatible default export).
 * Falls back to empty config if the file cannot be parsed.
 */
function loadConfigFile(cwd: string): Partial<CodemapConfig> {
  const jsPath = join(cwd, 'codemap.config.js');
  if (!existsSync(jsPath)) return {};

  try {
    const content = readFileSync(jsPath, 'utf-8');
    // Extract a JSON object from: export default { ... };
    const match = content.match(/export\s+default\s+({[\s\S]*?})\s*;?\s*$/m);
    if (match?.[1]) {
      return JSON.parse(match[1]) as Partial<CodemapConfig>;
    }
  } catch {
    // Not JSON-compatible, skip
  }

  return {};
}

/** Module config file names, in lookup order. */
export const CONFIG_FILE_NAMES: readonly string[] = [
  'codemap.config.ts',
  'codemap.config.mts',
  'codemap.config.js',
  'codemap.config.mjs',
];

/**
 * Load a `codemap.config.{ts,mts,js,mjs}` module (default export) from `cwd`.
 *
 * TypeScript config files rely on Node's built-in type stripping
 * (Node 22.18+ / 23.6+); on older runtimes use `codemap.config.mjs`.
 *
 * @param cwd - Directory to look in
 * @returns The exported configuration, or an empty object when no file exists
 * @throws {ConfigError} When the file exists but cannot be loaded or is invalid
 */
export async function loadConfigModule(cwd: string): Promise<Partial<CodemapConfig>> {
  for (const name of CONFIG_FILE_NAMES) {
    const filePath = join(cwd, name);
    if (!existsSync(filePath)) continue;

    let mod: { default?: unknown };
    try {
      mod = (await import(pathToFileURL(filePath).href)) as { default?: unknown };
    } catch (err) {
      throw new ConfigError(
        `Failed to load ${name}: ${err instanceof Error ? err.message : String(err)}`,
        { path: filePath }
      );
    }
    const value = mod.default;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ConfigError(`${name} must have a default export with a configuration object`, {
        path: filePath,
      });
    }
    const config = value as Partial<CodemapConfig>;
    validateConfig(config);
    return config;
  }
  return {};
}

/**
 * Load configuration including `codemap.config.{ts,mts,js,mjs}` modules.
 *
 * @param cwd - Current working directory
 * @param overrides - CLI flag overrides (highest priority)
 * @returns Fully resolved configuration
 */
export async function loadConfigAsync(
  cwd: string,
  overrides?: Partial<CodemapConfig>
): Promise<CodemapConfig> {
  const moduleConfig = await loadConfigModule(cwd);
  return loadConfig(cwd, { ...moduleConfig, ...overrides });
}

/**
 * Parse format string from CLI (comma-separated).
 *
 * @throws {ConfigError} When a format name is unknown or none is given
 */
export function parseFormatString(formatStr: string): FormatType[] {
  const parts = formatStr
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);
  for (const f of parts) {
    if (!VALID_FORMATS.has(f)) {
      throw new ConfigError(`Invalid format type: ${f}`, { validFormats: [...VALID_FORMATS] });
    }
  }
  if (parts.length === 0) {
    throw new ConfigError('No output format given', { validFormats: [...VALID_FORMATS] });
  }
  return parts as FormatType[];
}

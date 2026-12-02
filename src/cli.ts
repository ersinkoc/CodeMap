/**
 * CLI entry point for @oxog/codemap.
 *
 * Accessible via `npx @oxog/codemap` or `codemap` if installed globally.
 * @module
 */

import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { loadConfigAsync, parseFormatString } from './config.js';
import { setupKernel, type Kernel } from './kernel.js';
import { CodemapError } from './errors.js';
import { installHook, uninstallHook } from './plugins/optional/git-hooks.js';
import { injectIntoClaudeMd } from './plugins/optional/claude-md.js';
import { createFileWatcher } from './watcher.js';
import type { CodemapConfig, FormatType, ScanResult } from './types.js';

/** CLI argument parsing result */
interface CliArgs {
  root?: string;
  format?: string;
  watch?: boolean;
  incremental?: boolean;
  full?: boolean;
  debounce?: number;
  complexity?: boolean;
  monorepo?: boolean;
  command?: string;
  subcommand?: string;
  help?: boolean;
  version?: boolean;
}

/** Thrown for invalid command-line usage (exit code 2). */
class UsageError extends Error {}

const COMMANDS = ['inject', 'hook', 'init', 'stats'];

function parseDebounce(value: string | undefined): number {
  const n = value !== undefined && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n)) {
    throw new UsageError(
      `Invalid --debounce value: ${value ?? '(missing)'} (expected milliseconds, e.g. 300)`
    );
  }
  return n;
}

/**
 * Parse CLI arguments.
 */
function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {};
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg === '--help' || arg === '-h') {
      args.help = true;
    } else if (arg === '--version' || arg === '-v') {
      args.version = true;
    } else if (arg === '--watch' || arg === '-w') {
      args.watch = true;
    } else if (arg === '--incremental' || arg === '-i') {
      args.incremental = true;
    } else if (arg === '--full') {
      args.full = true;
    } else if (arg === '--complexity') {
      args.complexity = true;
    } else if (arg === '--monorepo') {
      args.monorepo = true;
    } else if (arg.startsWith('--format=')) {
      args.format = arg.slice('--format='.length);
    } else if (arg === '--format') {
      if (i + 1 >= argv.length) throw new UsageError('--format requires a value');
      args.format = argv[++i]!;
    } else if (arg.startsWith('--debounce=')) {
      args.debounce = parseDebounce(arg.slice('--debounce='.length));
    } else if (arg === '--debounce') {
      args.debounce = parseDebounce(argv[++i]);
    } else if (arg.startsWith('-') && arg !== '-') {
      throw new UsageError(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  // First positional could be a command or a root path
  if (positional.length > 0) {
    const first = positional[0]!;
    if (COMMANDS.includes(first)) {
      args.command = first;
      if (first === 'hook') {
        if (positional.length > 1) args.subcommand = positional[1]!;
      } else if (positional.length > 1) {
        // `codemap stats ./lib`, `codemap inject ./lib`
        args.root = positional[1]!;
      }
    } else {
      args.root = first;
    }
  }

  return args;
}

/**
 * Print help text.
 */
function printHelp(): void {
  console.log(`
@oxog/codemap - AST-based codebase structure extractor

Usage:
  codemap [root] [options]
  codemap <command> [options]

Commands:
  inject [root]       Inject map into CLAUDE.md
  hook install        Install git pre-commit hook
  hook uninstall      Remove git pre-commit hook
  init                Generate .codemapignore + codemap.config.mjs
  stats [root]        Show file, line and token counts

Options:
  --format=<type>     Output format: compact, json, markdown, llms-txt
  --watch, -w         Watch mode with auto-regeneration
  --incremental, -i   Re-parse only files whose content changed since the
                      last run (content-hash cache in <output>/cache.json)
  --full              Force full rescan
  --complexity        Enable complexity scoring
  --monorepo          Enable workspace detection
  --debounce=<ms>     Watch debounce interval (default: watch.debounce or 300)
  --help, -h          Show this help
  --version, -v       Show version

Configuration is read from codemap.config.{ts,mts,js,mjs}, package.json#codemap
and .codemaprc in the current directory; flags override it.
`);
}

/** Injected at build time by tsup (`define`). */
declare const __CODEMAP_VERSION__: string | undefined;

/**
 * Get the package version (build-time constant, package.json as fallback).
 */
function getVersion(): string {
  if (typeof __CODEMAP_VERSION__ === 'string') return __CODEMAP_VERSION__;
  const pkgPath = join(import.meta.dirname, '..', 'package.json');
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as Record<string, unknown>;
    if (typeof pkg['version'] === 'string') return pkg['version'];
  } catch {
    // fall through
  }
  return 'unknown';
}

/**
 * Execute a full scan and write output files.
 */
async function runScan(config: CodemapConfig): Promise<ScanResult> {
  const kernel = setupKernel(config);
  const result = await kernel.scan();
  writeOutputs(kernel, config, result);
  return result;
}

/**
 * File name for a format's output: `map.<extension>`, except that llms-txt is
 * written to `llms.txt` when compact (which owns `map.txt`) is also selected,
 * so neither overwrites the other.
 */
function outputFileName(format: string, extension: string, formats: readonly string[]): string {
  if (format === 'llms-txt' && formats.includes('compact')) return 'llms.txt';
  return `map.${extension}`;
}

/**
 * Write every configured format plus stats.json into the output directory.
 */
function writeOutputs(kernel: Kernel, config: CodemapConfig, result: ScanResult): void {
  const outputDir = config.output;
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  const formats = (
    Array.isArray(config.format) ? config.format : [config.format]
  ) as readonly FormatType[];
  for (const fmt of formats) {
    const formatter = kernel.getFormatter(fmt);
    if (formatter) {
      const output = formatter.format(result);
      writeFileSync(join(outputDir, outputFileName(fmt, formatter.extension, formats)), output);
    }
  }

  // Write stats
  writeFileSync(join(outputDir, 'stats.json'), JSON.stringify(result.stats, null, 2));
}

/**
 * Initialize config files.
 */
function runInit(cwd: string): void {
  // Create .codemapignore
  const ignorePath = join(cwd, '.codemapignore');
  if (!existsSync(ignorePath)) {
    writeFileSync(
      ignorePath,
      `# .codemapignore
# Files and directories to exclude from codemap scanning

*.test.ts
*.spec.ts
*.stories.tsx
__mocks__/
__tests__/
fixtures/
generated/
`
    );
    console.log('Created .codemapignore');
  }

  // Create a config module the CLI actually loads. Plain ESM with a JSDoc
  // type so it works on every supported Node version and with `npx` (no
  // local install or TypeScript loader needed).
  const hasConfig = [
    'codemap.config.ts',
    'codemap.config.mts',
    'codemap.config.js',
    'codemap.config.mjs',
  ].some((name) => existsSync(join(cwd, name)));
  if (!hasConfig) {
    writeFileSync(
      join(cwd, 'codemap.config.mjs'),
      `/** @type {Partial<import('@oxog/codemap').CodemapConfig>} */
export default {
  root: './src',
  output: '.codemap',
  format: ['compact'],
  complexity: true,
};
`
    );
    console.log('Created codemap.config.mjs');
  }

  // Update .gitignore to exclude codemap cache but keep map.txt
  const gitignorePath = join(cwd, '.gitignore');
  const codemapGitignore =
    '\n# Codemap (keep map.txt for LLM access)\n.codemap/*\n!.codemap/map.txt\n';
  if (existsSync(gitignorePath)) {
    const content = readFileSync(gitignorePath, 'utf-8');
    if (!content.includes('.codemap')) {
      writeFileSync(gitignorePath, content.trimEnd() + '\n' + codemapGitignore);
      console.log('Updated .gitignore');
    }
  }
}

/**
 * Main CLI entry point.
 */
async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);

  if (args.help) {
    printHelp();
    return;
  }

  if (args.version) {
    console.log(getVersion());
    return;
  }

  const cwd = process.cwd();

  // Handle commands
  if (args.command === 'init') {
    runInit(cwd);
    return;
  }

  if (args.command === 'hook') {
    if (args.subcommand === 'install') {
      const success = installHook(cwd);
      console.log(
        success ? 'Pre-commit hook installed.' : 'Failed to install hook (not a git repo?).'
      );
      if (!success) process.exitCode = 1;
    } else if (args.subcommand === 'uninstall') {
      const success = uninstallHook(cwd);
      console.log(success ? 'Pre-commit hook removed.' : 'Failed to remove hook.');
      if (!success) process.exitCode = 1;
    } else {
      throw new UsageError('Usage: codemap hook install|uninstall');
    }
    return;
  }

  // Flags apply to every scanning command
  const overrides: Record<string, unknown> = {};
  if (args.root) overrides['root'] = args.root;
  if (args.format) overrides['format'] = parseFormatString(args.format);
  if (args.incremental) overrides['incremental'] = true;
  if (args.full) overrides['incremental'] = false;
  if (args.complexity) overrides['complexity'] = true;
  if (args.monorepo) overrides['monorepo'] = true;

  const config = await loadConfigAsync(cwd, overrides);

  if (args.command === 'inject') {
    // CLAUDE.md always receives the compact map, whatever else is written.
    const kernel = setupKernel(config);
    const result = await kernel.scan();
    writeOutputs(kernel, config, result);
    const compact = kernel.getFormatter('compact')!.format(result);
    const success = injectIntoClaudeMd(cwd, compact);
    console.log(success ? 'Map injected into CLAUDE.md.' : 'Failed to inject.');
    if (!success) process.exitCode = 1;
    return;
  }

  if (args.command === 'stats') {
    const result = await runScan(config);
    console.log(`Files: ${result.stats.fileCount}`);
    console.log(`Lines: ${result.stats.totalLoc.toLocaleString()}`);
    console.log(`Tokens: ~${result.stats.totalTokens.toLocaleString()}`);
    console.log(`Scan time: ${result.stats.scanDurationMs}ms`);
    if (Object.keys(result.stats.languageBreakdown).length > 0) {
      console.log('Languages:');
      for (const [lang, count] of Object.entries(result.stats.languageBreakdown)) {
        console.log(`  ${lang}: ${count} files`);
      }
    }
    return;
  }

  if (args.watch) {
    const polling = typeof config.watch === 'object' && config.watch.polling;
    console.log(`Watching ${config.root} for changes${polling ? ' (polling)' : ''}...`);
    const kernel = setupKernel(config);

    // --debounce > config `watch.debounce` > 300 ms; `watch.polling` /
    // `watch.interval` are read from the config by the watcher.
    const watchConfig = typeof config.watch === 'object' ? config.watch : undefined;
    const watcher = createFileWatcher(
      kernel,
      config,
      args.debounce ?? watchConfig?.debounce ?? 300
    );

    // Set once the watcher has written a map, so a slower initial scan that
    // started before the change cannot overwrite it with an older one.
    let updatedByWatcher = false;
    watcher.on('change', (event) => {
      // Regenerated maps are written to disk, not only reported.
      updatedByWatcher = true;
      writeOutputs(kernel, config, event.map);
      console.log(
        `Map updated: ${event.changedFiles.length} file(s) changed | ~${event.map.stats.totalTokens} tokens`
      );
    });

    watcher.on('error', (err) => {
      console.error('Watch error:', err.message);
    });

    // Initial scan runs after the watcher is attached, so a change made while
    // it runs (or right after "Waiting for changes") is never missed.
    try {
      const initial = await kernel.scan();
      if (!updatedByWatcher) writeOutputs(kernel, config, initial);
      console.log('Initial scan complete. Waiting for changes...');
    } catch (err) {
      console.error('Initial scan failed:', err instanceof Error ? err.message : err);
    }

    const stop = (): void => {
      watcher.close();
      console.log('\nWatcher closed.');
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return;
  }

  const result = await runScan(config);
  console.log(
    `Scan complete: ${result.stats.fileCount} files | ${result.stats.totalLoc.toLocaleString()} LOC | ~${result.stats.totalTokens.toLocaleString()} tokens | ${result.stats.scanDurationMs}ms`
  );
}

main().catch((err: unknown) => {
  if (err instanceof UsageError) {
    console.error(err.message);
    console.error('Run `codemap --help` for usage.');
    process.exit(2);
  }
  if (err instanceof CodemapError) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
  console.error('Fatal error:', err);
  process.exit(1);
});

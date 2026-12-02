/**
 * End-to-end CLI tests: src/cli.ts is bundled with tsup (same settings as the
 * published bin) into a temp dir and run as a child process.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { spawn, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { build } from 'tsup';

const repo = join(__dirname, '..', '..');
const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf-8')) as {
  version: string;
  bin: Record<string, string>;
};
let outDir: string;
let cli: string;
let work: string;

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'codemap-cli-build-'));
  await build({
    entry: { cli: join(repo, 'src/cli.ts') },
    format: ['esm'],
    outDir,
    platform: 'node',
    target: 'node22',
    banner: { js: '#!/usr/bin/env node' },
    define: { __CODEMAP_VERSION__: JSON.stringify(pkg.version) },
    silent: true,
    config: false,
  });
  cli = join(outDir, 'cli.js');
}, 60_000);

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

afterEach(() => {
  if (work) rmSync(work, { recursive: true, force: true });
  work = '';
});

function project(files: Record<string, string>): string {
  work = mkdtempSync(join(tmpdir(), 'codemap-cli-'));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(work, p)), { recursive: true });
    writeFileSync(join(work, p), c);
  }
  return work;
}

function run(cwd: string, ...args: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf-8' });
}

describe('codemap CLI', () => {
  it('package.json bin points at the built CLI', () => {
    expect(pkg.bin).toEqual({ codemap: 'dist/cli.js' });
  });

  it('--version prints the package version', () => {
    const r = run(tmpdir(), '--version');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(pkg.version);
  });

  it('--help lists commands', () => {
    const r = run(tmpdir(), '--help');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('hook install');
    expect(r.stdout).toContain('stats [root]');
  });

  it('scans the default ./src root and writes map.txt + stats.json', () => {
    const d = project({ 'src/a.ts': 'export function hello() {}\n' });
    const r = run(d);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Scan complete: 1 files');
    expect(readFileSync(join(d, '.codemap', 'map.txt'), 'utf-8')).toContain('hello');
    expect(JSON.parse(readFileSync(join(d, '.codemap', 'stats.json'), 'utf-8')).fileCount).toBe(1);
  });

  it('`stats <root>` scans the given root (0.2.0 ignored it and scanned ./src)', () => {
    const d = project({
      'src/s.ts': 'export const s = 1;\n',
      'lib/a.ts': 'export const a = 1;\n',
      'lib/b.ts': 'export const b = 1;\n',
    });
    const r = run(d, 'stats', './lib');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Files: 2');
  });

  it('rejects an unknown --format instead of silently writing no map', () => {
    const d = project({ 'src/a.ts': 'export const a = 1;\n' });
    const r = run(d, '--format=jsn');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Invalid format type: jsn');
    expect(existsSync(join(d, '.codemap'))).toBe(false);
  });

  it('writes every requested format', () => {
    const d = project({ 'src/a.ts': 'export const a = 1;\n' });
    const r = run(d, '--format', 'compact,json,markdown');
    expect(r.status).toBe(0);
    for (const f of ['map.txt', 'map.json', 'map.md'])
      expect(existsSync(join(d, '.codemap', f))).toBe(true);
  });

  it('compact and llms-txt together write map.txt and llms.txt (0.3.0: llms-txt overwrote map.txt)', () => {
    const d = project({ 'src/a.ts': 'export const a = 1;\n' });
    expect(run(d, '--format=compact,llms-txt').status).toBe(0);
    expect(readFileSync(join(d, '.codemap', 'map.txt'), 'utf-8')).toMatch(/^# CODEMAP — /);
    expect(readFileSync(join(d, '.codemap', 'llms.txt'), 'utf-8')).toMatch(/^# Codebase Map/);

    // llms-txt alone keeps its 0.3.0 file name
    const e = project({ 'src/a.ts': 'export const a = 1;\n' });
    expect(run(e, '--format=llms-txt').status).toBe(0);
    expect(readFileSync(join(e, '.codemap', 'map.txt'), 'utf-8')).toMatch(/^# Codebase Map/);
    expect(existsSync(join(e, '.codemap', 'llms.txt'))).toBe(false);
  });

  it('--help describes --incremental as the content-hash cache, not git-changed files', () => {
    const r = run(tmpdir(), '--help');
    expect(r.stdout).not.toContain('git-changed');
    expect(r.stdout).toMatch(/--incremental, -i +Re-parse only files whose content changed/);
    expect(r.stdout).toContain('cache.json');
  });

  it('rejects unknown options and invalid --debounce values with exit code 2', () => {
    const d = project({ 'src/a.ts': 'export const a = 1;\n' });
    expect(run(d, '--frmat=json').status).toBe(2);
    const bad = run(d, '--watch', '--debounce=abc');
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('Invalid --debounce value: abc');
    expect(run(d, '--format').status).toBe(2);
    expect(run(d, 'hook').status).toBe(2);
  });

  it('reports a missing/empty root as an error (exit 1) without a stack trace', () => {
    const d = project({ 'README.md': 'x' });
    const r = run(d);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('No scannable files found');
    expect(r.stderr).not.toContain('    at ');
  });

  it('`init` writes a config that the CLI actually loads (0.2.0 wrote an ignored codemap.config.ts)', () => {
    const d = project({
      'src/a.ts': 'export const a = 1;\n',
      'lib/b.ts': 'export const b = 1;\n',
      '.gitignore': 'node_modules\n',
    });
    const init = run(d, 'init');
    expect(init.status).toBe(0);
    expect(existsSync(join(d, 'codemap.config.mjs'))).toBe(true);
    expect(existsSync(join(d, '.codemapignore'))).toBe(true);
    expect(readFileSync(join(d, '.gitignore'), 'utf-8')).toContain('!.codemap/map.txt');

    const cfgPath = join(d, 'codemap.config.mjs');
    writeFileSync(
      cfgPath,
      readFileSync(cfgPath, 'utf-8')
        .replace("'./src'", "'./lib'")
        .replace("['compact']", "['json']")
    );
    const r = run(d);
    expect(r.status).toBe(0);
    const map = JSON.parse(readFileSync(join(d, '.codemap', 'map.json'), 'utf-8'));
    expect(map.files.map((f: { path: string }) => f.path)).toEqual(['b.ts']);
  });

  it('honours the .codemapignore created next to the project when scanning ./src', () => {
    const d = project({
      'src/a.ts': 'export const a = 1;\n',
      'src/generated/g.ts': 'export const g = 1;\n',
      '.codemapignore': 'generated/\n',
    });
    const r = run(d, 'stats');
    expect(r.stdout).toContain('Files: 1');
  });

  it('`inject <root>` writes the compact map into CLAUDE.md', () => {
    const d = project({ 'lib/a.ts': 'export function injected() {}\n' });
    const r = run(d, 'inject', './lib', '--format=json');
    expect(r.status).toBe(0);
    const md = readFileSync(join(d, 'CLAUDE.md'), 'utf-8');
    expect(md).toContain('<!-- CODEMAP:START -->');
    expect(md).toContain('ƒ injected');
    expect(existsSync(join(d, '.codemap', 'map.json'))).toBe(true);
  });

  it('`--incremental` keeps its cache in the output dir and reuses it', () => {
    const d = project({ 'a.ts': 'export const a = 1;\n' });
    expect(run(d, '.', '--incremental').status).toBe(0);
    expect(existsSync(join(d, '.codemap', 'cache.json'))).toBe(true);
    expect(existsSync(join(dirname(d), '.codemap', 'cache.json'))).toBe(false);
    run(d, '.', '--incremental');
    const stats = JSON.parse(readFileSync(join(d, '.codemap', 'stats.json'), 'utf-8'));
    expect(stats).toMatchObject({ incremental: true, changedFiles: 0 });
  });

  // The map is rewritten while the watcher runs; a read can hit a missing or partial file.
  const mapIncludes = (dir: string, text: string): boolean => {
    try {
      return readFileSync(join(dir, '.codemap', 'map.txt'), 'utf-8').includes(text);
    } catch {
      return false;
    }
  };

  it('watch mode rewrites the map on disk when a file changes', async () => {
    const d = project({ 'a.ts': 'export function first() {}\n' });
    const child = spawn(process.execPath, [cli, '.', '--watch', '--debounce=50'], { cwd: d });
    let out = '';
    child.stdout.on('data', (b: Buffer) => (out += b.toString()));
    child.stderr.on('data', (b: Buffer) => (out += b.toString()));
    const waitFor = async (pred: () => boolean, ms = 10_000): Promise<void> => {
      const start = Date.now();
      while (!pred()) {
        if (Date.now() - start > ms) throw new Error(`timeout; output:\n${out}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    try {
      await waitFor(() => out.includes('Waiting for changes'));
      writeFileSync(join(d, 'a.ts'), 'export function first() {}\nexport function second() {}\n');
      await waitFor(() => mapIncludes(d, 'second'));
      // The log line can arrive after the file is written
      await waitFor(() => out.includes('Map updated'));
      // Writing into .codemap (inside the watched root) must not loop
      const updatesBefore = out.split('Map updated').length;
      await new Promise((r) => setTimeout(r, 400));
      expect(out.split('Map updated').length).toBe(updatesBefore);
    } finally {
      child.kill('SIGINT');
      await new Promise((r) => child.once('exit', r));
    }
  }, 20_000);

  it('watch mode reads watch.polling / interval / debounce from the config file', async () => {
    const d = project({
      'a.ts': 'export function first() {}\n',
      'codemap.config.mjs':
        "export default { root: '.', watch: { polling: true, interval: 100, debounce: 20 } };\n",
    });
    const child = spawn(process.execPath, [cli, '--watch'], { cwd: d });
    let out = '';
    child.stdout.on('data', (b: Buffer) => (out += b.toString()));
    child.stderr.on('data', (b: Buffer) => (out += b.toString()));
    const waitFor = async (pred: () => boolean, ms = 10_000): Promise<void> => {
      const start = Date.now();
      while (!pred()) {
        if (Date.now() - start > ms) throw new Error(`timeout; output:\n${out}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    try {
      await waitFor(() => out.includes('Waiting for changes'));
      expect(out).toContain('for changes (polling)...');
      writeFileSync(join(d, 'a.ts'), 'export function first() {}\nexport function second() {}\n');
      await waitFor(() => mapIncludes(d, 'second'));
      await waitFor(() => out.includes('Map updated'));
      expect(out).toContain('Map updated: 1 file(s) changed');
    } finally {
      child.kill('SIGINT');
      await new Promise((r) => child.once('exit', r));
    }
  }, 20_000);

  it('hook install/uninstall leaves no residue', () => {
    const d = project({ 'src/a.ts': 'export const a = 1;\n' });
    spawnSync('git', ['init', '-q', d]);
    expect(run(d, 'hook', 'install').stdout).toContain('installed');
    expect(existsSync(join(d, '.git', 'hooks', 'pre-commit'))).toBe(true);
    expect(run(d, 'hook', 'uninstall').stdout).toContain('removed');
    expect(existsSync(join(d, '.git', 'hooks', 'pre-commit'))).toBe(false);
  });

  it('hook install fails with exit code 1 outside a git repository', () => {
    const d = project({ 'src/a.ts': 'export const a = 1;\n' });
    const r = run(d, 'hook', 'install');
    expect(r.status).toBe(1);
  });
});

/**
 * Regression tests for scanner / kernel / analysis bugs fixed in 0.3.0.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { scan } from '../../src/index.js';
import { walkSourceFiles, readIgnorePatterns, getLanguageForExtension } from '../../src/scanner.js';
import { shouldIgnore, matchGlob } from '../../src/utils/glob-matcher.js';
import { analyzeCode } from '../../src/plugins/optional/code-analysis.js';
import type { FileAnalysis, ScanResult } from '../../src/types.js';

let dir: string;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function mk(): string {
  dir = mkdtempSync(join(tmpdir(), 'codemap-hard-'));
  return dir;
}

describe('scan() output', () => {
  it('includes the code-analysis sections in result.output (README Quick Start)', async () => {
    const d = mk();
    write(join(d, 'a.ts'), "import { b } from './b';\nexport const x = b;\n");
    write(join(d, 'b.ts'), 'export const b = 1;\nexport const unused = 2;\n');
    const r = await scan(d);
    expect(r.analysis).toBeDefined();
    expect(r.output).toContain('## REVERSE DEPS');
    expect(r.output).toContain('## UNUSED EXPORTS');
    expect(r.output).toContain('unused');
  });

  it('does not crash on module specifiers that are Object.prototype keys', async () => {
    const d = mk();
    write(
      join(d, 'a.ts'),
      "import x from 'constructor';\nimport { y } from 'toString';\nimport z from '__proto__';\nexport const a = 1;\n"
    );
    const r = await scan(d);
    expect(Object.keys(r.externalDeps).sort()).toEqual(['__proto__', 'constructor', 'toString']);
    expect(r.externalDeps['constructor']).toEqual(['x']);
  });

  it('attaches per-workspace results with monorepo: true', async () => {
    const d = mk();
    write(join(d, 'package.json'), JSON.stringify({ workspaces: ['packages/*'] }));
    write(join(d, 'packages', 'a', 'package.json'), '{}');
    write(join(d, 'packages', 'a', 'index.ts'), 'export const a = 1;\n');
    write(join(d, 'packages', 'b', 'package.json'), '{}');
    write(join(d, 'packages', 'b', 'main.ts'), 'export const b = 1;\nexport const c = 2;\n');
    const r = await scan(d, { monorepo: true });
    expect(Object.keys(r.workspaces ?? {}).sort()).toEqual(['packages/a', 'packages/b']);
    expect(r.workspaces!['packages/b']!.files.map((f) => f.path)).toEqual(['main.ts']);
    expect(r.output).toContain('## WORKSPACES');
    expect(r.output).toContain('packages/b (1 files');

    const json = await scan(d, { monorepo: true, format: 'json' });
    expect(JSON.parse(json.output!).workspaces['packages/a'].files).toEqual(['index.ts']);
  });
});

describe('scanner', () => {
  it('follows a symlink cycle only once (no duplicate files)', () => {
    const d = mk();
    write(join(d, 'a.ts'), 'export const a = 1;\n');
    mkdirSync(join(d, 'sub'));
    symlinkSync('..', join(d, 'sub', 'up'));
    const files = walkSourceFiles(d);
    expect(files.map((f) => f.relativePath)).toEqual(['a.ts']);
  });

  it('includes files reached through a symlinked directory once', () => {
    const d = mk();
    write(join(d, 'real', 'x.ts'), 'export const x = 1;\n');
    symlinkSync(join(d, 'real'), join(d, 'alias'));
    const files = walkSourceFiles(d).map((f) => f.relativePath);
    expect(files).toHaveLength(1);
  });

  it('returns files in a deterministic, sorted order', () => {
    const d = mk();
    for (const name of ['zeta.ts', 'alpha.ts', 'mid/b.ts', 'mid/a.ts', 'beta.ts']) {
      write(join(d, name), 'export const v = 1;\n');
    }
    expect(walkSourceFiles(d).map((f) => f.relativePath)).toEqual([
      'alpha.ts',
      'beta.ts',
      'mid/a.ts',
      'mid/b.ts',
      'zeta.ts',
    ]);
  });

  it('walks deeply nested directory trees iteratively', () => {
    const d = mk();
    let p = d;
    for (let i = 0; i < 200; i++) p = join(p, 'd');
    write(join(p, 'deep.ts'), 'export const deep = 1;\n');
    expect(walkSourceFiles(d)).toHaveLength(1);
  });

  it('maps .cjs and .cts to the TypeScript/JavaScript parser', () => {
    expect(getLanguageForExtension('.cjs')).toBe('typescript');
    expect(getLanguageForExtension('.cts')).toBe('typescript');
    expect(getLanguageForExtension('.constructor')).toBeUndefined();
    expect(getLanguageForExtension('.__proto__')).toBeUndefined();
  });
});

describe('ignore patterns', () => {
  it('supports root-anchored patterns (/gen)', () => {
    expect(shouldIgnore('gen', ['/gen'])).toBe(true);
    expect(shouldIgnore('gen/g.ts', ['/gen'])).toBe(true);
    expect(shouldIgnore('src/gen', ['/gen'])).toBe(false);
    expect(matchGlob('gen.ts', '/*.ts')).toBe(true);
    expect(matchGlob('a/gen.ts', '/*.ts')).toBe(false);
    expect(shouldIgnore('gen/keep.ts', ['/gen', '!/gen/keep.ts'])).toBe(false);
  });

  it('applies anchored .codemapignore entries during a scan', async () => {
    const d = mk();
    write(join(d, 'a.ts'), 'export const a = 1;\n');
    write(join(d, 'gen', 'g.ts'), 'export const g = 1;\n');
    write(join(d, 'lib', 'gen', 'kept.ts'), 'export const k = 1;\n');
    write(join(d, '.codemapignore'), '/gen\n');
    const r = await scan(d);
    expect(r.files.map((f) => f.path)).toEqual(['a.ts', 'lib/gen/kept.ts']);
  });

  it('reads the project .codemapignore (created by `codemap init`) when scanning ./src', async () => {
    const d = mk();
    write(join(d, 'src', 'a.ts'), 'export const a = 1;\n');
    write(join(d, 'src', 'generated', 'g.ts'), 'export const g = 1;\n');
    write(join(d, 'src', 'legacy', 'l.ts'), 'export const l = 1;\n');
    write(join(d, 'src', 'other', 'legacy', 'o.ts'), 'export const o = 1;\n');
    write(join(d, '.codemapignore'), '# comment\ngenerated/\n/src/legacy\n/elsewhere\n');
    const old = process.cwd();
    process.chdir(d);
    try {
      const r = await scan('./src');
      expect(r.files.map((f) => f.path)).toEqual(['a.ts', 'other/legacy/o.ts']);
    } finally {
      process.chdir(old);
    }
  });

  it('rebases anchored and negated project patterns onto the scan root', () => {
    const d = mk();
    write(join(d, '.codemapignore'), '/src/a\n!/src/a/keep.ts\n/other\nplain\n');
    write(join(d, 'src', '.codemapignore'), 'local\n');
    expect(readIgnorePatterns(join(d, 'src'), d)).toEqual(['/a', '!/a/keep.ts', 'plain', 'local']);
    // Scanning the project dir itself reads its file once, unchanged
    expect(readIgnorePatterns(d, d)).toEqual(['/src/a', '!/src/a/keep.ts', '/other', 'plain']);
    // A root outside cwd only uses its own file
    expect(readIgnorePatterns(join(d, 'src'), join(d, 'src', 'nested'))).toEqual(['local']);
  });

  it('anchors patterns with a middle slash, as gitignore does', () => {
    expect(shouldIgnore('src/generated', ['src/generated'])).toBe(true);
    expect(shouldIgnore('packages/app/src/generated', ['src/generated'])).toBe(false);
    expect(shouldIgnore('packages/app/lib/x.gen.ts', ['lib/*.gen.ts'])).toBe(false);
    expect(shouldIgnore('a/b/generated', ['**/generated'])).toBe(true);
    expect(shouldIgnore('a/b/generated', ['generated/'])).toBe(true);
    expect(shouldIgnore('z/a/x/b', ['a/**/b'])).toBe(false);
  });

  it('rebases project patterns with a middle slash onto the scan root', async () => {
    const d = mk();
    for (const f of [
      'generated/a.ts',
      'feature/generated/b.ts',
      'feature/c.ts',
      'gen/keep.ts',
      'gen/drop.ts',
      'deep/tmp/t.ts',
    ]) {
      write(join(d, 'src', f), 'export const x = 1;\n');
    }
    write(
      join(d, '.codemapignore'),
      'src/generated\nsrc/gen/*.ts\n!src/gen/keep.ts\nsrc/**/tmp\nlib/x\n'
    );
    expect(readIgnorePatterns(join(d, 'src'), d)).toEqual([
      '/generated',
      '/gen/*.ts',
      '!/gen/keep.ts',
      '/**/tmp',
    ]);
    // Deeper roots: globbed parent segments, `**`, trailing `/`; patterns naming the root or a parent are dropped
    write(join(d, 'packages', 'app', '.keep'), '');
    write(
      join(d, '.codemapignore'),
      '/packages\n/packages/app\npackages/*/gen/\n**/out\npackages/web/x\n'
    );
    expect(readIgnorePatterns(join(d, 'packages', 'app'), d)).toEqual(['/gen/', '/**/out']);
    write(
      join(d, '.codemapignore'),
      'src/generated\nsrc/gen/*.ts\n!src/gen/keep.ts\nsrc/**/tmp\nlib/x\n'
    );
    const old = process.cwd();
    process.chdir(d);
    try {
      const r = await scan('./src');
      expect(r.files.map((f) => f.path)).toEqual([
        'feature/c.ts',
        'feature/generated/b.ts',
        'gen/keep.ts',
      ]);
    } finally {
      process.chdir(old);
    }
  });
});

describe('circular dependency detection', () => {
  function file(path: string, deps: string[]): FileAnalysis {
    return {
      path,
      language: 'typescript',
      loc: 1,
      estimatedTokens: 1,
      imports: deps.map((d) => ({ from: d, names: ['x'], kind: 'internal' as const })),
      exports: [],
      functions: [],
      classes: [],
      interfaces: [],
      types: [],
      enums: [],
      constants: [],
    };
  }

  function result(files: FileAnalysis[]): ScanResult {
    return {
      root: '/nonexistent-root',
      timestamp: '',
      files,
      dependencyGraph: {},
      externalDeps: {},
      stats: {
        fileCount: files.length,
        totalLoc: 0,
        totalTokens: 0,
        languageBreakdown: {},
        scanDurationMs: 0,
        incremental: false,
      },
    };
  }

  it('is linear on large, densely cyclic graphs (was O(V·(V+E)), ~17s for 3000 files)', () => {
    const N = 5000;
    const files: FileAnalysis[] = [];
    for (let i = 0; i < N; i++) {
      files.push(file(`f${i}.ts`, [`./f${(i + 1) % N}`, `./f${(i + 7) % N}`]));
    }
    const start = performance.now();
    const analysis = analyzeCode(result(files));
    const ms = performance.now() - start;
    expect(analysis.circularDeps.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(2000);
  });

  it('handles a 20 000-file import chain without stack overflow', () => {
    const N = 20000;
    const files: FileAnalysis[] = [];
    for (let i = 0; i < N; i++)
      files.push(file(`f${i}.ts`, i + 1 < N ? [`./f${i + 1}`] : ['./f0']));
    const analysis = analyzeCode(result(files));
    expect(analysis.circularDeps).toHaveLength(1);
    expect(analysis.circularDeps[0]).toHaveLength(N + 1);
  });
});

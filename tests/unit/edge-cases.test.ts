/**
 * Edge cases for utilities and analysis helpers that the feature-oriented
 * suites do not reach (whitespace-only patterns, unterminated strings, empty
 * workspace entries, non-relative internal imports, ...).
 */
import { describe, it, expect } from 'vitest';
import { shouldIgnore } from '../../src/utils/glob-matcher.js';
import { stripComments } from '../../src/utils/comment-stripper.js';
import { joinAllmanBraces } from '../../src/utils/brace-counter.js';
import { splitWorkspaces } from '../../src/plugins/optional/monorepo.js';
import { analyzeCode } from '../../src/plugins/optional/code-analysis.js';
import type { FileAnalysis, ScanResult } from '../../src/types.js';

function makeFile(path: string, overrides: Partial<FileAnalysis> = {}): FileAnalysis {
  return {
    path,
    language: 'typescript',
    loc: 1,
    estimatedTokens: 1,
    imports: [],
    exports: [],
    functions: [],
    classes: [],
    interfaces: [],
    types: [],
    enums: [],
    constants: [],
    ...overrides,
  };
}

function makeResult(files: FileAnalysis[]): ScanResult {
  return {
    root: '/project',
    timestamp: '2026-01-01T00:00:00.000Z',
    files,
    dependencyGraph: {},
    externalDeps: {},
    stats: {
      fileCount: files.length,
      totalLoc: files.length,
      totalTokens: files.length,
      languageBreakdown: { typescript: files.length },
      scanDurationMs: 0,
      incremental: false,
    },
  };
}

describe('shouldIgnore', () => {
  it('ignores whitespace-only patterns', () => {
    expect(shouldIgnore('src/a.ts', ['   '])).toBe(false);
    expect(shouldIgnore('src/a.ts', ['   ', 'src/**'])).toBe(true);
  });
});

describe('stripComments edge cases', () => {
  it('treats a leading slash as the start of a regex literal', () => {
    const out = stripComments('/a\\/b/.test(x); // note', 'typescript');
    expect(out).toContain('.test(x);');
    expect(out).not.toContain('note');
  });

  it('blanks a trailing backslash at the end of the input', () => {
    const src = 'const s = "abc\\';
    const out = stripComments(src, 'typescript');
    expect(out.length).toBe(src.length);
    expect(out.startsWith('const s =')).toBe(true);
  });

  it('stops Ruby strings at an unterminated line end', () => {
    const src = ['a = "open', 'b = \'open', 'c = 1 # comment'].join('\n');
    const out = stripComments(src, 'ruby');
    const lines = out.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('c = 1');
    expect(lines[2]).not.toContain('comment');
  });
});

describe('joinAllmanBraces', () => {
  it('does not join a K&R header whose body closes on the same line', () => {
    const lines = ['class A', '  extends B {}'];
    expect(joinAllmanBraces(lines)).toEqual(lines);
  });
});

describe('splitWorkspaces', () => {
  it('skips workspace entries that normalise to the root', () => {
    const result = makeResult([makeFile('packages/a/index.ts')]);
    const out = splitWorkspaces(result, ['./', 'packages/a']);
    expect(Object.keys(out)).toEqual(['packages/a']);
    expect(out['packages/a']!.files.map((f) => f.path)).toEqual(['index.ts']);
  });
});

describe('analyzeCode import resolution', () => {
  it('resolves exact paths and .js-suffixed paths, and ignores non-relative internal imports', () => {
    const files = [
      makeFile('src/main.ts', {
        imports: [
          { from: './b.ts', names: ['b'], kind: 'internal' },
          { from: './c.js', names: ['c'], kind: 'internal' },
          { from: 'app/d', names: ['d'], kind: 'internal' },
        ],
      }),
      makeFile('src/b.ts'),
      makeFile('src/c.js.ts'),
    ];
    const analysis = analyzeCode(makeResult(files));
    expect(analysis.reverseDeps['src/b.ts']).toEqual(['src/main.ts']);
    expect(analysis.reverseDeps['src/c.js.ts']).toEqual(['src/main.ts']);
    expect(Object.keys(analysis.reverseDeps).some((k) => k.includes('app/d'))).toBe(false);
  });
});

/**
 * Regression tests for bugs fixed in 0.3.1 (custom parser discovery and
 * smaller parser/formatter output bugs). Allman braces: allman-braces.test.ts;
 * watch polling: watcher.test.ts; CLI file names/help: integration/cli.test.ts.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { codemap, createPlugin } from '../../src/index.js';
import { walkSourceFiles } from '../../src/scanner.js';
import { createKernel } from '../../src/kernel.js';
import type {
  CodemapPlugin,
  CodemapKernel,
  FileAnalysis,
  LanguageParser,
  OutputFormatter,
  ScanResult,
} from '../../src/types.js';
import { createJavaParserPlugin } from '../../src/plugins/optional/java-parser.js';
import { createCsharpParserPlugin } from '../../src/plugins/optional/csharp-parser.js';
import { createRustParserPlugin } from '../../src/plugins/optional/rust-parser.js';
import { createRubyParserPlugin } from '../../src/plugins/optional/ruby-parser.js';
import { createTypescriptParserPlugin } from '../../src/plugins/core/typescript-parser.js';
import { createCompactFormatterPlugin } from '../../src/plugins/core/compact-formatter.js';
import { createLlmsTxtFormatterPlugin } from '../../src/plugins/optional/llms-txt-formatter.js';
import { createMarkdownFormatterPlugin } from '../../src/plugins/optional/markdown-formatter.js';

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function project(files: Record<string, string>): string {
  dir = mkdtempSync(join(tmpdir(), 'codemap-031-'));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
  return dir;
}

function emptyAnalysis(path: string, language: string, functions: string[]): FileAnalysis {
  return {
    path,
    language: language as FileAnalysis['language'],
    loc: 1,
    estimatedTokens: 1,
    imports: [],
    exports: [],
    functions: functions.map((name) => ({
      name,
      params: [],
      returnType: '',
      exported: true,
      loc: 1,
    })),
    classes: [],
    interfaces: [],
    types: [],
    enums: [],
    constants: [],
  };
}

function parserPlugin(name: string, extensions: string[], calls: string[] = []): CodemapPlugin {
  return createPlugin({
    name: `${name}-plugin`,
    version: '1.0.0',
    install(kernel) {
      kernel.registerParser({
        name,
        extensions,
        parse(_content, filePath) {
          calls.push(filePath);
          return emptyAnalysis(filePath, name, [`from_${name}`]);
        },
      });
    },
  });
}

describe('custom parsers for new extensions', () => {
  it('discovers and parses files with a registered extension (codemap().use())', async () => {
    const d = project({ 'a.lua': 'function hello() end\n', 'b.ts': 'export const b = 1;\n' });
    const calls: string[] = [];
    const r = await codemap()
      .root(d)
      .use(parserPlugin('lua', ['.lua'], calls))
      .scan();
    expect(calls).toEqual(['a.lua']);
    expect(r.files.map((f) => f.path)).toEqual(['a.lua', 'b.ts']);
    expect(r.stats.languageBreakdown).toMatchObject({ lua: 1, typescript: 1 });
    expect(r.output).toContain('from_lua');
  });

  it('accepts extensions without a dot or in upper case', async () => {
    const d = project({ 'x.LUA': 'x\n', 'y.lua': 'y\n' });
    const calls: string[] = [];
    await codemap()
      .root(d)
      .use(parserPlugin('lua', ['LUA'], calls))
      .scan();
    expect(calls).toEqual(['x.LUA', 'y.lua']);
  });

  it('still replaces a built-in parser registered under its language id', async () => {
    const d = project({
      'a.ts': 'export function real() {}\n',
      'b.tsx': 'export function realToo() {}\n',
    });
    const r = await codemap()
      .root(d)
      .use(parserPlugin('typescript', ['.ts']))
      .scan();
    expect(r.files.map((f) => f.functions[0]!.name)).toEqual([
      'from_typescript',
      'from_typescript',
    ]);
  });

  it('keeps built-in extensions with their built-in language', async () => {
    const d = project({ 'a.ts': 'export function real() {}\n' });
    const calls: string[] = [];
    const r = await codemap()
      .root(d)
      .use(parserPlugin('my-ts', ['.ts'], calls))
      .scan();
    expect(calls).toEqual([]);
    expect(r.files[0]!.functions[0]!.name).toBe('real');
  });

  it('honours the languages filter for custom languages', async () => {
    const d = project({ 'a.lua': 'x\n', 'b.ts': 'export const b = 1;\n' });
    const r = await codemap()
      .root(d)
      .languages(['typescript'])
      .use(parserPlugin('lua', ['.lua']))
      .scan();
    expect(r.files.map((f) => f.path)).toEqual(['b.ts']);
  });

  it('getParserForExtension normalizes the extension', () => {
    const kernel = createKernel({ root: '.', output: '.codemap', format: 'compact' });
    kernel.use(parserPlugin('lua', ['.lua']));
    expect(kernel.getParserForExtension('LUA')?.name).toBe('lua');
    expect(kernel.customExtensions()).toEqual({ '.lua': 'lua' });
  });

  it('does not add extra extensions of parsers named like a built-in language', () => {
    const kernel = createKernel({ root: '.', output: '.codemap', format: 'compact' });
    kernel.use(createRubyParserPlugin()); // also lists .rake/.gemspec
    kernel.use(parserPlugin('typescript', ['.ts', '.vue']));
    expect(kernel.customExtensions()).toEqual({});
  });

  it('walkSourceFiles maps extra extensions and never overrides built-in ones', () => {
    const d = project({ 'a.lua': '', 'b.ts': '', 'c.txt': '' });
    const files = walkSourceFiles(d, { extraExtensions: { '.lua': 'lua', '.ts': 'other' } });
    expect(files.map((f) => [f.relativePath, f.language])).toEqual([
      ['a.lua', 'lua'],
      ['b.ts', 'typescript'],
    ]);
  });
});

function parserOf(factory: () => CodemapPlugin): LanguageParser {
  let captured: LanguageParser | undefined;
  factory().install({
    registerParser: (p: LanguageParser) => (captured = p),
  } as unknown as CodemapKernel);
  return captured!;
}

function formatterOf(factory: () => CodemapPlugin): OutputFormatter {
  let captured: OutputFormatter | undefined;
  factory().install({
    registerFormatter: (f: OutputFormatter) => (captured = f),
  } as unknown as CodemapKernel);
  return captured!;
}

function resultWith(file: FileAnalysis): ScanResult {
  return {
    root: '/p',
    timestamp: '2026-12-01T00:00:00Z',
    files: [file],
    dependencyGraph: {},
    externalDeps: {},
    stats: {
      fileCount: 1,
      totalLoc: 1,
      totalTokens: 1,
      languageBreakdown: {},
      scanDurationMs: 1,
      incremental: false,
    },
  };
}

describe('output fixes', () => {
  it('Java: a public constructor has no return type (was "→ public")', () => {
    const r = parserOf(createJavaParserPlugin).parse(
      'public class Repo<T> {\n  public Repo(List<T> items) {\n  }\n  public T get(int i) {\n    return null;\n  }\n}',
      'Repo.java'
    );
    const [ctor, get] = r.classes[0]!.methods;
    expect(ctor).toMatchObject({ name: 'Repo', returnType: '', scope: 'public' });
    expect(ctor!.params).toEqual([{ name: 'items', type: 'List<T>' }]);
    expect(get).toMatchObject({ name: 'get', returnType: 'T' });
    expect(formatterOf(createCompactFormatterPlugin).format(resultWith(r))).toContain(
      '    .Repo(items: List<T>)\n'
    );
  });

  it('C#: a public constructor has no return type', () => {
    const r = parserOf(createCsharpParserPlugin).parse(
      'public class Repo {\n  public Repo(int size) {\n  }\n  public int Count() {\n    return 0;\n  }\n}',
      'Repo.cs'
    );
    expect(r.classes[0]!.methods.map((m) => [m.name, m.returnType])).toEqual([
      ['Repo', ''],
      ['Count', 'int'],
    ]);
  });

  it('Rust: trait method return types do not keep the trailing ";"', () => {
    const r = parserOf(createRustParserPlugin).parse(
      'pub trait Store {\n    fn get(&self) -> Option<String>;\n    fn key(&self) -> [u8; 32];\n    fn put(&mut self);\n    fn d(&self) -> i32 { 1 }\n}',
      'lib.rs'
    );
    expect(r.traits![0]!.methods.map((m) => m.returnType)).toEqual([
      'Option<String>',
      '[u8;32]',
      '()',
      'i32',
    ]);
  });

  it('Ruby: no "unknown" return type and attr_* accessors are listed', () => {
    const r = parserOf(createRubyParserPlugin).parse(
      'class User\n  attr_accessor :name, :email\n  attr_reader :id\n  attr_writer :token\n\n  def greet(other)\n  end\n\n  private\n\n  attr_reader :secret\nend\n',
      'user.rb'
    );
    const cls = r.classes[0]!;
    expect(cls.properties.map((p) => p.name)).toEqual(['name', 'email', 'id', 'token', 'secret']);
    expect(cls.methods.map((m) => [m.name, m.returnType, m.scope])).toEqual([
      ['name', '', 'public'],
      ['name=', '', 'public'],
      ['email', '', 'public'],
      ['email=', '', 'public'],
      ['id', '', 'public'],
      ['token=', '', 'public'],
      ['greet', '', 'public'],
      ['secret', '', 'private'],
    ]);
    const out = formatterOf(createCompactFormatterPlugin).format(resultWith(r));
    expect(out).not.toContain('unknown');
    expect(out).toContain('    .name=(value)\n');
    expect(out).toContain('    .greet(other)\n');
  });

  it('TypeScript: optional interface methods are extracted', () => {
    const r = parserOf(createTypescriptParserPlugin).parse(
      'export interface Options {\n  name: string;\n  debug?: boolean;\n  run(input: string): Promise<void>;\n  stop?(): void;\n}\n',
      'types.ts'
    );
    expect(r.interfaces[0]!.methods!.map((m) => m.name)).toEqual(['run', 'stop']);
  });

  const options: FileAnalysis = {
    ...emptyAnalysis('types.ts', 'typescript', []),
    interfaces: [
      {
        name: 'Options',
        exported: true,
        properties: [
          { name: 'name', type: 'string' },
          { name: 'debug', type: 'boolean', optional: true },
        ],
        methods: [
          {
            name: 'run',
            params: [{ name: 'input', type: 'string', optional: true }],
            returnType: 'void',
            exported: true,
            loc: 1,
          },
        ],
      },
    ],
    classes: [
      {
        name: 'Repo',
        methods: [{ name: 'Repo', params: [], returnType: '', exported: true, loc: 1 }],
        properties: [],
        exported: true,
        loc: 1,
      },
    ],
  };

  it('llms-txt keeps "?" on optional members, lists interface methods and has no dangling arrow', () => {
    const out = formatterOf(createLlmsTxtFormatterPlugin).format(resultWith(options));
    expect(out).toContain(
      '- Interface: Options { name: string, debug?: boolean }\n  - run(input?: string) → void\n'
    );
    expect(out).toContain('  - Repo()\n');
  });

  it('markdown lists interface methods and has no dangling arrow', () => {
    const out = formatterOf(createMarkdownFormatterPlugin).format(resultWith(options));
    expect(out).toContain('  - `debug?: boolean`\n  - `run(input?: string) → void`');
    expect(out).toContain('`Repo()`');
  });
});

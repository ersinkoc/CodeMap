/**
 * README examples, verbatim. Every ```typescript block of README.md is reproduced below
 * between `README` markers (imports omitted: they are hoisted to the top of this file and
 * point at the package source) and run. A line marked `// (test)` inside a block is not part
 * of the README (the drift guard leaves it out).
 *
 * The examples scan `./src` of the current directory, so every test runs inside a small
 * project written to a temporary directory (the process changes into it and back, and the
 * directory is removed afterwards): `services/user.ts` with `UserService` / `User`, two files
 * that import it, an unused `utils/legacy.ts` and an entry `index.ts`. No real repository is
 * scanned.
 *
 * The two custom-parser blocks return a placeholder (`{ /* FileAnalysis *\/ }`): they are
 * listed as fragments in the drift guard, and what their prose claims is checked with a real
 * parser in "Custom Plugin (README prose)".
 *
 * The drift guard at the bottom fails when the README changes without this file, and checks
 * that every name a README block imports is exported by the package.
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { scan, codemap, createPlugin, defineConfig } from '../../src/index.js';
import type { FileAnalysis, WatchEvent } from '../../src/types.js';

const readmePath = join(__dirname, '..', '..', 'README.md');
const sourcePath = join(__dirname, 'readme-examples.test.ts');

const PROJECT: Record<string, string> = {
  'src/services/base.ts': 'export class BaseService {}\n',
  'src/services/user.ts': `import { BaseService } from './base';

export interface User {
  id: string;
  name: string;
}

export class UserService extends BaseService {
  async getById(id: string): Promise<User> {
    return { id, name: 'Ada' };
  }
}
`,
  'src/routes/api.ts': `import { UserService } from '../services/user';

export const users = new UserService();
`,
  'src/controllers/auth.ts': `import type { User } from '../services/user';

export function login(user: User): string {
  return user.id;
}
`,
  'src/utils/legacy.ts': `export function oldHelper(): void {}
export function deprecatedFn(): void {}
`,
  'src/index.ts': `import { users } from './routes/api';
import { login } from './controllers/auth';

export { users, login };
`,
  'src/services/user.test.ts': "import { UserService } from './user';\n",
  'src/main.go': 'package main\n\nfunc Main() {}\n',
  'src/tool.py': 'def tool():\n    pass\n',
};

function write(root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

let project: string;
let previousCwd: string;

beforeAll(() => {
  previousCwd = process.cwd();
  project = mkdtempSync(join(tmpdir(), 'codemap-readme-'));
  write(project, PROJECT);
  process.chdir(project);
});

afterAll(() => {
  process.chdir(previousCwd);
  rmSync(project, { recursive: true, force: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(join(project, '.codemap'), { recursive: true, force: true });
});

function captureLogs(): unknown[][] {
  const logs: unknown[][] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logs.push(args);
  });
  return logs;
}

/** The README comment lines that follow `console.log(map.output);`, without the `// `. */
function quickStartComment(): string[] {
  const readme = readFileSync(readmePath, 'utf8');
  const start = readme.indexOf('console.log(map.output);\n') + 'console.log(map.output);\n'.length;
  return readme
    .slice(start, readme.indexOf('```', start))
    .split('\n')
    .filter((line) => line.startsWith('//'))
    .map((line) => line.replace(/^\/\/ ?/, ''));
}

describe('README examples', () => {
  it('Quick Start', async () => {
    const logs = captureLogs();
    // README:begin
    const map = await scan('./src');
    console.log(map.output);
    // # CODEMAP — ./src
    // ## FILES
    // ━━ services/user.ts (120L) [~340T]
    //   ◆ UserService ← BaseService (95L)
    //     .async getById(id: string) → Promise<User>
    //   ◇ User { id: string, name: string }
    //
    // ## REVERSE DEPS (who imports me?)
    //   services/user.ts ← controllers/auth.ts, routes/api.ts
    //
    // ## UNUSED EXPORTS
    //   ⚠ utils/legacy.ts: oldHelper, deprecatedFn
    // README:end
    expect(logs).toEqual([[map.output]]);
    const lines = map.output!.split('\n');
    // Every line of the README excerpt is in the output, with the line and token counts of this project
    const sizes = (line: string) =>
      line.replace(/\(\d+L\) \[~\d+T\]/, '(nL) [~nT]').replace(/ \(\d+L\)$/, ' (nL)');
    const excerpt = quickStartComment().filter((line) => line !== '');
    expect(excerpt).toHaveLength(10);
    for (const line of excerpt) {
      // the README abbreviates the section title
      const expected = line === '## UNUSED EXPORTS' ? '## UNUSED EXPORTS (exported but never imported)' : line;
      expect(lines.map(sizes), line).toContain(sizes(expected));
    }
    expect(lines).toContain('━━ services/user.ts (10L) [~65T]');
    expect(lines).toContain('  ◆ UserService ← BaseService (5L)');
    // Test files are ignored by default
    expect(map.files.map((file) => file.path)).not.toContain('services/user.test.ts');
  });

  it('Simple API', async () => {
    const logs = captureLogs();
    // README:begin
    // Basic scan
    const map = await scan('./src');

    // With options
    const jsonMap = await scan('./src', {
      format: 'json',
      incremental: true,
      complexity: true,
    });

    // Access analysis results
    if (map.analysis) {
      console.log('Circular deps:', map.analysis.circularDeps);
      console.log('Orphan files:', map.analysis.orphanFiles);
      console.log('Unused exports:', map.analysis.unusedExports);
    }
    // README:end
    expect(logs).toEqual([
      ['Circular deps:', []],
      ['Orphan files:', ['main.go', 'tool.py', 'utils/legacy.ts']],
      [
        'Unused exports:',
        [
          { file: 'main.go', name: 'Main' },
          { file: 'tool.py', name: 'tool' },
          { file: 'utils/legacy.ts', name: 'oldHelper' },
          { file: 'utils/legacy.ts', name: 'deprecatedFn' },
        ],
      ],
    ]);
    const json = JSON.parse(jsonMap.output!) as { files: FileAnalysis[] };
    expect(json.files.map((file) => file.path)).toContain('services/user.ts');
    expect(jsonMap.files.every((file) => typeof file.complexity === 'number')).toBe(true);
    // incremental: the content-hash cache is written, and a second scan re-parses nothing
    expect(existsSync(join(project, '.codemap', 'cache.json'))).toBe(true);
    const again = await scan('./src', { format: 'json', incremental: true, complexity: true });
    expect(again.stats.incremental).toBe(true);
    expect(again.files).toEqual(jsonMap.files);
  });

  it('Builder API', async () => {
    // README:begin
    const map = await codemap()
      .root('./src')
      .format('compact')
      .ignore('**/*.test.ts', '**/*.spec.ts')
      .languages(['typescript', 'go'])
      .incremental()
      .withComplexity()
      .scan();
    // README:end
    const paths = map.files.map((file) => file.path);
    expect(paths).toContain('services/user.ts');
    expect(paths).toContain('main.go');
    // Python is not one of the selected languages
    expect(paths).not.toContain('tool.py');
    expect(map.output).toContain('━━ services/user.ts');
    // Token estimates are always computed
    expect(map.stats.totalTokens).toBeGreaterThan(0);
    expect(map.files.every((file) => file.estimatedTokens > 0)).toBe(true);
  });

  it('Watch Mode', async () => {
    const logs = captureLogs();
    const sigint = process.listeners('SIGINT');
    const changed = new Promise<WatchEvent>((done) => {
      // README:begin
      const watcher = codemap()
        .root('./src')
        .debounce(300)
        .watch();

      watcher.on('change', (event) => {
        console.log(`Updated: ${event.changedFiles.length} files`);
        console.log(`Tokens: ~${event.map.stats.totalTokens}`);
        done(event); // (test)
      });

      process.on('SIGINT', () => watcher.close());
      // README:end
    });
    const [onSigint] = process.listeners('SIGINT').filter((listener) => !sigint.includes(listener));
    try {
      // Let the watcher start, then change one file
      await new Promise((done) => setTimeout(done, 200));
      writeFileSync(join(project, 'src/utils/legacy.ts'), PROJECT['src/utils/legacy.ts'] + 'export const added = 1;\n');
      const event = await changed;
      expect(event.changedFiles).toHaveLength(1);
      expect(event.map.files.find((file) => file.path === 'utils/legacy.ts')!.constants).toHaveLength(1);
      expect(logs).toEqual([['Updated: 1 files'], [`Tokens: ~${event.map.stats.totalTokens}`]]);
    } finally {
      // The README's SIGINT handler closes the watcher
      expect(onSigint).toBeTypeOf('function');
      onSigint!('SIGINT');
      process.removeListener('SIGINT', onSigint!);
      writeFileSync(join(project, 'src/utils/legacy.ts'), PROJECT['src/utils/legacy.ts']!);
    }
  }, 15_000);

  it('Custom Plugin (README prose; the README parsers return a placeholder)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'codemap-readme-plugin-'));
    try {
      write(root, {
        'Main.kt': 'class Main {\n  fun run() {}\n}\n',
        'init.lua': 'local function greet(name)\n  print(name)\nend\n',
      });
      const parsed = (name: string, filePath: string, content: string): FileAnalysis => ({
        path: filePath,
        language: 'typescript',
        loc: content.split('\n').length,
        estimatedTokens: 1,
        imports: [],
        exports: [],
        functions: [{ name, params: [], returnType: 'void', exported: true, loc: 1 }],
        classes: [],
        interfaces: [],
        types: [],
        enums: [],
        constants: [],
      });
      const kotlinPlugin = createPlugin({
        name: 'kotlin',
        version: '1.0.0',
        install(kernel) {
          kernel.registerParser({
            name: 'kotlin',
            extensions: ['.kt', '.kts'],
            parse(content, filePath) {
              return parsed('fromKotlinPlugin', filePath, content);
            },
          });
        },
      });
      const luaPlugin = createPlugin({
        name: 'lua',
        version: '1.0.0',
        install(kernel) {
          kernel.registerParser({
            name: 'lua',
            extensions: ['.lua'],
            parse(content, filePath) {
              return parsed('fromLuaPlugin', filePath, content);
            },
          });
        },
      });
      const without = await codemap().root(root).scan();
      expect(without.files.map((file) => file.path)).toEqual(['Main.kt']);
      expect(without.files[0]!.classes.map((c) => c.name)).toEqual(['Main']);

      const map = await codemap().root(root).use(kotlinPlugin).use(luaPlugin).scan();
      const byPath = Object.fromEntries(map.files.map((file) => [file.path, file]));
      // A parser named like a built-in language replaces it
      expect(byPath['Main.kt']!.functions.map((f) => f.name)).toEqual(['fromKotlinPlugin']);
      // A parser with a new name adds its extensions to the scan
      expect(byPath['init.lua']!.functions.map((f) => f.name)).toEqual(['fromLuaPlugin']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('Configuration', () => {
    // README:begin
    // codemap.config.ts
    const config = // (test)
    defineConfig({
      root: './src',
      output: '.codemap',
      format: ['compact', 'json'],
      ignore: ['**/*.test.ts'],
      incremental: true,
      complexity: true,
      monorepo: true,
      watch: { debounce: 300, polling: false, interval: 1000 }, // used by `codemap --watch`
    });
    // README:end
    expect(config).toEqual({
      root: './src',
      output: '.codemap',
      format: ['compact', 'json'],
      ignore: ['**/*.test.ts'],
      incremental: true,
      complexity: true,
      monorepo: true,
      watch: { debounce: 300, polling: false, interval: 1000 },
    });
  });
});

describe('README drift guard', () => {
  const readme = readFileSync(readmePath, 'utf8');
  const blocks = [...readme.matchAll(/```(?:typescript|ts|js|javascript)\n([\s\S]*?)```/g)].map(
    (m) => m[1]!
  );
  const normalize = (text: string) =>
    text
      .split('\n')
      .filter((line) => !line.startsWith('import '))
      .join('\n')
      .replace(/^export default /gm, '')
      .replace(/\s+/g, ' ')
      .trim();
  /** README blocks that are not code to run, each with the reason. */
  const FRAGMENTS = new Map([
    [
      normalize(`const kotlinPlugin = createPlugin({
  name: 'kotlin',
  version: '1.0.0',
  install(kernel) {
    kernel.registerParser({
      name: 'kotlin',
      extensions: ['.kt', '.kts'],
      parse(content, filePath) {
        // Parse Kotlin source files
        return { /* FileAnalysis */ };
      },
    });
  },
});

const map = await codemap().use(kotlinPlugin).scan();`),
      'the parser returns a placeholder; checked with a real parser in "Custom Plugin (README prose)"',
    ],
    [
      normalize(`const luaPlugin = createPlugin({
  name: 'lua',
  version: '1.0.0',
  install(kernel) {
    kernel.registerParser({
      name: 'lua',
      extensions: ['.lua'], // .lua files are now discovered and passed to parse()
      parse(content, filePath) {
        return { /* FileAnalysis */ };
      },
    });
  },
});`),
      'the parser returns a placeholder; checked with a real parser in "Custom Plugin (README prose)"',
    ],
  ]);

  it('every README example is reproduced verbatim in this file', () => {
    const source = readFileSync(sourcePath, 'utf8');
    // lines marked "(test)" are not part of the README
    const reproduced = [...source.matchAll(/\/\/ README:begin\n([\s\S]*?)\/\/ README:end/g)].map((m) =>
      normalize(m[1]!.replace(/^.*\/\/ \(test\).*\n/gm, ''))
    );
    const code = blocks.map(normalize);
    expect(code.filter((text) => FRAGMENTS.has(text))).toEqual([...FRAGMENTS.keys()]);
    for (const text of code) {
      if (!FRAGMENTS.has(text)) expect(reproduced, text.slice(0, 60)).toContain(text);
    }
    expect(blocks).toHaveLength(7);
    expect(reproduced).toHaveLength(5);
  });

  it('every name a README block imports is exported by the package', async () => {
    const entry = (await import('../../src/index.js')) as Record<string, unknown>;
    const imports = blocks.flatMap((block) => [...block.matchAll(/^import \{([^}]*)\} from '([^']+)';$/gm)]);
    expect(imports).toHaveLength(6);
    for (const [, names, from] of imports) {
      expect(from).toBe('@oxog/codemap');
      for (const name of names!.split(',').map((n) => n.trim())) {
        expect(entry, name).toHaveProperty(name);
      }
    }
  });
});

# @oxog/codemap

AST-based codebase structure extractor for token-efficient LLM navigation.

Scans your codebase and produces a compact structural map — function signatures, class hierarchies, type definitions, dependency graphs — that fits into an LLM's context window at **10-25x fewer tokens** than reading raw source files.

**v0.3.2** also handles declaration headers that span several lines before an Allman brace (`class A` / `extends B` / `implements C` / `{`, multi-line parameter lists) and lists every Java enum constant written on one line.

**v0.3.1** parses Allman-style braces (`{` on the next line, as in C# and PHP/PSR-12), runs custom parsers for new file extensions, writes `--format=compact,llms-txt` to two separate files and reads `watch.polling` / `watch.interval` from the config.

**v0.3.0** made the documented features real: incremental re-parsing, monorepo workspaces, config files and watch-mode map writing now work, and the parsers handle generic classes, nested generics, `export default`, regex literals and multi-line strings found in real code. See the [CHANGELOG](./CHANGELOG.md).

## Install

```bash
npm install @oxog/codemap
```

## Quick Start

```typescript
import { scan } from '@oxog/codemap';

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
```

## Features

- **11 Languages** — TypeScript/JavaScript, Go, Python, Rust, PHP, Java, C#, Kotlin, Swift, Ruby, Dart
- **4 Output Formats** — Compact (default), JSON, Markdown, llms.txt
- **Zero Dependencies** — Everything built from scratch
- **Plugin Architecture** — Micro-kernel with auto-detection
- **Watch Mode** — Auto-regenerate on file changes
- **Incremental Scanning** — Content-hash cache (`.codemap/cache.json`); unchanged files are not re-parsed
- **Monorepo Support** — pnpm/yarn/npm workspaces (per-workspace results and a `## WORKSPACES` section)
- **CLAUDE.md Integration** — Auto-inject map for AI coding assistants
- **Git Hooks** — Pre-commit auto-generation
- **Complexity Scoring** — Cyclomatic complexity per file

### Code Analysis (v0.1.0)

- **Reverse Dependencies** — See who imports each file (`kernel.ts ← builder.ts, cli.ts`)
- **Circular Dependencies** — Detect dependency cycles (`A → B → C → A`)
- **Orphan Files** — Find dead modules not imported by anyone
- **Unused Exports** — Find exported symbols never imported in the project
- **Entry Points** — Auto-detect from `package.json` (`main`, `bin`, `exports`)

## Usage

### Simple API

```typescript
import { scan } from '@oxog/codemap';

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
```

### Builder API

```typescript
import { codemap } from '@oxog/codemap';

const map = await codemap()
  .root('./src')
  .format('compact')
  .ignore('**/*.test.ts', '**/*.spec.ts')
  .languages(['typescript', 'go'])
  .incremental()
  .withComplexity()
  .scan();
```

Token estimates (`estimatedTokens`, `stats.totalTokens`) are always computed; `withTokenCounts()` and the
`tokenCounts` option are deprecated no-ops kept for compatibility.

### Watch Mode

```typescript
import { codemap } from '@oxog/codemap';

const watcher = codemap()
  .root('./src')
  .debounce(300)
  .watch();

watcher.on('change', (event) => {
  console.log(`Updated: ${event.changedFiles.length} files`);
  console.log(`Tokens: ~${event.map.stats.totalTokens}`);
});

process.on('SIGINT', () => watcher.close());
```

`codemap --watch` uses recursive `fs.watch`. On file systems where native change events are unreliable
(network drives, some containers and VMs), set `watch: { polling: true, interval: 1000 }` in the config file to
poll the source files every `interval` milliseconds (default 1000) instead. `watch.debounce` sets the default
debounce (`--debounce` overrides it). The `watch` setting does not start watch mode by itself.

### CLI

```bash
# Basic scan
npx @oxog/codemap

# Custom root and format
npx @oxog/codemap ./lib --format=json

# Watch mode
npx @oxog/codemap --watch --debounce=500

# Incremental scan: re-parse only files whose content changed since the last run
# (content-hash cache in .codemap/cache.json; the map is identical to a full scan)
npx @oxog/codemap --incremental

# Several formats at once (compact → map.txt, llms-txt → llms.txt)
npx @oxog/codemap --format=compact,llms-txt

# Enable complexity scoring
npx @oxog/codemap --complexity

# Inject into CLAUDE.md
npx @oxog/codemap inject

# Git hooks
npx @oxog/codemap hook install
npx @oxog/codemap hook uninstall

# Initialize config
npx @oxog/codemap init

# Show stats (optionally for another root)
npx @oxog/codemap stats
npx @oxog/codemap stats ./lib

# Monorepo: scan the workspace root
npx @oxog/codemap . --monorepo
```

Unknown options or formats are rejected (exit code 2 for usage errors, 1 for scan/config errors).
Watch mode rewrites the files in `.codemap/` on every change; changes inside the output
directory and ignored paths do not trigger a rescan.

Errors thrown by your callbacks: a failed rescan and an error thrown or rejected by a `change` listener go to the
`error` listeners; with no `error` listener, or when an `error` listener itself fails, they are logged with
`console.error` (prefix `[@oxog/codemap]`). The watcher keeps running either way.

### Custom Plugin

```typescript
import { codemap, createPlugin } from '@oxog/codemap';

const kotlinPlugin = createPlugin({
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

const map = await codemap().use(kotlinPlugin).scan();
```

A parser named like a built-in language (`'kotlin'` above) replaces that language's parser. A parser with a new
name adds its extensions to the scan:

```typescript
const luaPlugin = createPlugin({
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
});
```

Built-in extensions (`.ts`, `.go`, …) always go to the built-in language's parser (or its replacement).

Errors thrown by plugin code: a failing `install`, `onInit`, `onScanComplete` or formatter rejects `scan()`; a
parser that throws leaves that file without symbols and emits `scan:error`; an event listener registered with `kernel.on()` that throws
or rejects is logged with `console.error` (prefix `[@oxog/codemap]`) and does not stop the scan or the other
listeners.

## Output Example

```
# CODEMAP — ./src
# Generated: 2026-03-14 | Files: 39 | LOC: 6,869 | ~73,615 tokens

## EXTERNAL DEPS
  node:path: resolve, join, extname, relative
  node:fs: existsSync, readFileSync, writeFileSync, ...

## FILES

━━ kernel.ts (247L) [~2,667T]
  ƒ createKernel(config: CodemapConfig) → Kernel
  ƒ setupKernel(config: CodemapConfig, extraPlugins?: readonly CodemapPlugin[]) → Kernel
  ◆ Kernel ⊳ CodemapKernel<CodemapContext> (295L)
    .use(plugin: CodemapPlugin)
    .async scan() → Promise<ScanResult>
    .registerParser(parser: LanguageParser)
    .getFormatter(name: string) → OutputFormatter | undefined

━━ scanner.ts (111L) [~1,204T]
  ƒ scanDirectory() → ScannedFile[]
  ƒ readIgnoreFile(dir: string) → string[]

## DEPENDENCY GRAPH
  kernel.ts → ./errors.js, ./scanner.js, ./token-estimator.js
  scanner.ts → ./utils/glob-matcher.js, ./language-map.js

## ENTRY POINTS
  ▶ index.ts
  ▶ cli.ts

## REVERSE DEPS (who imports me?)
  kernel.ts ← builder.ts, cli.ts, index.ts, watcher.ts
  scanner.ts ← kernel.ts, plugins/optional/ignore.ts
  types.ts ← builder.ts, cli.ts, config.ts, kernel.ts, ...

## CIRCULAR DEPS
  ⟳ a.ts → b.ts → c.ts → a.ts

## ORPHAN FILES (not imported by anyone)
  ⚠ utils/deprecated.ts

## UNUSED EXPORTS (exported but never imported)
  ⚠ utils/helpers.ts: oldFunction, legacyHelper
```

## Output Formats

| Format | CLI output file | Use Case | Token Efficiency |
|--------|-----------------|----------|-----------------|
| `compact` | `map.txt` | LLM context injection (default) | Best |
| `json` | `map.json` | Programmatic consumption | Good |
| `markdown` | `map.md` | Human reading, GitHub | Good |
| `llms-txt` | `map.txt`, or `llms.txt` when `compact` is also selected | llms.txt spec compliance | Good |

## Symbol Legend

```
ƒ Function       ◆ Class         ◇ Interface
τ Type alias      ε Enum          κ Constant
⚛ Component      🪝 Hook          ✦ Struct
Δ Trait           λ Method         ∂ Decorator
← extends         ⊳ implements    ↗ Re-export
▶ Entry point     ⟳ Circular dep  ⚠ Warning
```

## Configuration

The CLI reads configuration from the current directory, in this priority order:
command-line flags > `codemap.config.{ts,mts,js,mjs}` > `package.json#codemap` > `.codemaprc` (JSON) > defaults.
`codemap init` creates a `codemap.config.mjs` and a `.codemapignore`.
`codemap.config.ts` needs a Node version with built-in TypeScript type stripping (22.18+); use
`codemap.config.mjs` otherwise. The `scan()` API reads `.codemaprc` and `package.json#codemap`
(config modules are only executed by the CLI). A malformed `.codemaprc` is reported as a `ConfigError`.

```typescript
// codemap.config.ts
import { defineConfig } from '@oxog/codemap';

export default defineConfig({
  root: './src',
  output: '.codemap',
  format: ['compact', 'json'],
  ignore: ['**/*.test.ts'],
  incremental: true,
  complexity: true,
  monorepo: true,
  watch: { debounce: 300, polling: false, interval: 1000 }, // used by `codemap --watch`
});
```

### Ignoring files

Besides the built-in ignores (`node_modules`, `dist`, tests, `*.d.ts`, …), patterns are read from
`.codemapignore` in the project directory (where `codemap init` puts it) and in the scan root.
Patterns follow gitignore syntax: `*`, `**`, `?`, `[abc]`, `!negation`, and trailing `/` for
directories. A pattern containing a `/` other than a trailing one (`/generated`, `src/generated`)
is anchored to the directory of the ignore file (patterns from the `ignore` option: the scan root);
only slash-free patterns (`generated`, `*.gen.ts`) match at any depth. Use `**/src/generated`
to match at any depth. A pattern that cannot be compiled is reported as a `ConfigError`.

## Supported Languages

| Language | Extensions | Accuracy |
|----------|-----------|----------|
| TypeScript/JavaScript | `.ts` `.tsx` `.js` `.jsx` `.mjs` `.mts` `.cjs` `.cts` | ~90% |
| Go | `.go` | ~85% |
| Python | `.py` | ~85% |
| Rust | `.rs` | ~85% |
| PHP | `.php` | ~85% |
| Java | `.java` | ~85% |
| C# | `.cs` | ~85% |
| Kotlin | `.kt` `.kts` | ~85% |
| Swift | `.swift` | ~85% |
| Ruby | `.rb` | ~85% |
| Dart | `.dart` | ~85% |

## Links

- [Documentation](https://codemap.oxog.dev)
- [GitHub](https://github.com/ersinkoc/CodeMap)
- [npm](https://www.npmjs.com/package/@oxog/codemap)

## License

MIT - [Ersin KOC](https://x.com/ersinkoc)

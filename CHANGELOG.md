# Changelog

## [Unreleased]

### Fixed

- `watch()`: errors (a failed rescan, a `change` listener that throws or rejects) were silently lost when no `error` listener was registered, and an `error` listener that threw was ignored. They are now logged with `console.error` (prefix `[@oxog/codemap]`).
- Plugin event listeners (`kernel.on(...)`) that throw or reject were silently ignored; they are now logged with `console.error` (prefix `[@oxog/codemap]`). The scan and the remaining listeners still run.

## [0.5.4] - 2026-12-04

### Fixed

- `watch()`: an async `change` listener that rejected (for example one writing the map with `fs/promises`) crashed the process with an unhandled rejection; a listener that throws was already reported to the `error` listeners. Rejections are now reported the same way. An `error` listener that throws or rejects no longer stops the other `error` listeners or crashes the process when `fs.watch` itself fails.
- Plugin event listeners (`kernel.on('scan:complete', ...)`) that are async and reject are now ignored like listeners that throw, instead of crashing the process with an unhandled rejection.

## [0.5.3] - 2026-12-04

### Fixed

- A configuration key set to `undefined` (e.g. `root: process.env.CODEMAP_ROOT` in `codemap.config.mjs` with the variable unset) replaced the value from `.codemaprc` / `package.json` or the default instead of being ignored; for `root` or `output` the CLI then crashed with `The "paths[1]" argument must be of type string. Received undefined`. Keys whose value is `undefined` are now ignored in every configuration source.

## [0.5.2] - 2026-12-03

### Fixed

- `codemap hook install` appended its block after an existing pre-commit hook's trailing `exit`, so it never ran while the CLI reported success. The block now goes before a trailing `exit`, and `hook uninstall` gives the hook back byte-for-byte.
- **TypeScript/JavaScript string literal types** were blanked out of the map: a parameter typed `mode: 'read'` was dropped, `(): 'a' | 'b'` showed the return type `|`, interface properties and constants typed `'read' | 'write'` showed `|`, and a method returning `'r'` showed `{return;}`. Literal types, template literal types (`` `on${string}` ``) and string defaults (`y = 'd'`) are now shown as written. Strings still never count as code or braces.
- **ES private methods** (`#inc()`, `static async #load()`) were missing from class members. They are now listed with private scope, under their `#name`.
- **Lines of code** (`loc`) no longer skip every line that starts with `#`. Only Python, Ruby and PHP treat `#` as a comment there; in TypeScript/JavaScript (`#count = 0;` private fields), Rust (`#[derive(...)]`, `#![...]`), C# (`#if`, `#region`), Swift (`#if`) and the other languages such lines are code and are now counted, as is a PHP 8 `#[Attribute]` line. A `#!` shebang on the first line is still not counted. The incremental cache format version is bumped so cached files are re-analysed.

## [0.5.1] - 2026-12-02

### Documentation

- README "Simple API" example compiles: it declared `const map` twice in one scope (TypeScript error TS2451); the scan with options is now `jsonMap`. The Quick Start output sample shows the class line with its line count (`◆ UserService ← BaseService (95L)`) and the reverse dependencies in the sorted order the map prints them.

### Internal

- `tests/readme/readme-examples.test.ts` runs every README example verbatim on a small project written to a temporary directory and checks what it prints and returns (the Quick Start sample line by line, analysis results, incremental cache, language filter, a real watch-mode change event, `defineConfig`). The two custom-parser blocks return a placeholder; their documented behaviour (replacing a built-in parser, adding a new extension) is checked with real parsers. A drift guard fails when a README block changes without the test, and checks that every name a README block imports is exported.

## [0.5.0] - 2026-12-02

### Fixed

- **Ruby `private def name`** (and `protected def`, `public def`, `private_class_method def self.name`, `public_class_method def self.name`) methods were missing from the map. They are now listed with that visibility, which applies to that method only.
- **Ruby heredocs, regex literals and %-literals** were read as code: a `def`, `end`, `if`, `do`, quote or `#` inside `<<~EOS` / `<<-EOS` / `<<EOS` bodies (quoted terminators and several heredocs on one line included), `/…/` regexes or `%r{…}`, `%w[…]`, `%i(…)`, `%q`/`%Q` literals could unbalance blocks and hide or misplace later methods. They are now blanked like strings; `class << self`, `arr << x`, division and modulo are left alone.
- **A `{` or `}` inside a Kotlin or Swift backtick-quoted name** (`` fun `returns { when open`() ``) was counted as a block brace, so the following methods were lost or misplaced.
- **Ruby: modifier `if` / `unless` / `while` / `until`** (`call(x) if ready?`) were counted as blocks waiting for an `end`. Every enclosing class, module and method then ran to the end of the file: later top-level methods were listed as methods of an earlier class, and parsing took quadratic time (about 1 s for 30,000 lines; now about 40 ms, in line with the other parsers). Block ends are now matched only for real block openers; `x = if …`, `while … do`, `end.map`, the body of `private def …`, one-line `def a; end` and endless methods (`def area = w * h`) are balanced correctly too.
- **Kotlin and Swift backtick-quoted names** (`` fun `doesn't crash`() ``, `` class `Holder` ``, `` func `default`() ``) were missing from the map, and a quote inside such a name was taken for the start of a string. They are now listed as written, backticks included.
- **Swift identifiers and operator functions** now follow the Swift grammar: names may use its full identifier ranges, emoji included (`func 🐶()`, `class 🚀Rocket`), and operator implementations (`static func + (…)`, `static func ==(…)`, `prefix func √(…)`, `static func ..<(…)`) are listed. The Swift parser also compiles its declaration patterns once instead of on every line.
- **Non-ASCII identifiers in the other languages.** Declarations, members and parameters named with non-ASCII letters (`def größe()`, `class Größe`, `func Ärger()`, `fn größe()`, `public void berechne()` in a class `Größe`, …) were missing from the Python, Go, Java, Kotlin, Rust, C#, Swift, PHP and Ruby maps. Each parser now follows its language's identifier rules: Python, Rust and Swift use Unicode XID; Go uses Unicode letters and digits, and a name is exported when it starts with a Unicode upper-case letter (`Ärger`); Java also accepts `$`; Kotlin and C# use Unicode letters, digits and connectors; PHP and Ruby accept any non-ASCII character (Ruby constants may start with any upper-case letter, `MÄX = 3`). Dart identifiers are ASCII by definition, but may contain `$`: Dart names such as `$init` or `C$` were dropped and are now kept.
- **TypeScript arrow functions with a return type spanning several lines** (`(): Map<` … `> => new Map()`) were listed as constants; they are now functions with their return type. Arrow return types containing `=>` (`(): Promise<(x: number) => void> =>`) were cut at that `=>`, and arrows with a function-typed parameter (`(cb: () => void): number =>`) lost their return type; both are now read in full.
- **TypeScript body-less declarations** (`declare function h(): void;`, overload signatures) showed the next line of the file as part of their return type.
- **Ignore patterns containing a slash now follow gitignore.** A pattern with a `/` other than a trailing one (`src/generated`, `lib/*.gen.ts`) is anchored to the directory of the `.codemapignore` it comes from (patterns from the `ignore` option: the scan root). Before, such patterns also matched at any depth, so `src/generated` excluded `packages/app/src/generated` as well, and the same pattern in the project `.codemapignore` did not apply at all when scanning `./src`. **This may change what gets excluded:** write `**/src/generated` to keep matching at any depth. Slash-free patterns (`generated`, `generated/`, `*.gen.ts`) still match at any depth.
- **An ignore pattern that cannot be compiled** (e.g. `foo[\`) now fails with `ConfigError: Invalid ignore pattern "foo[\": …` (exit code 1 in the CLI) instead of a raw `SyntaxError` from the regular-expression engine.
- **TypeScript/JavaScript non-ASCII identifiers** (`function berechne(größe)`, `const λ = …`, `class Größe`, `function 计算()`) were missing from the map. Identifiers now follow Unicode ID_Start/ID_Continue (plus `$` and `_`), in declarations, members, parameters and imports; a component name may start with any uppercase letter (`Über`).
- **TypeScript expression-bodied arrow functions** (`const double = (x) => x * 2;`) reported a `loc` running to the next `{` in the file or to its end; it now ends with the expression's statement.
- **TypeScript arrow functions whose body starts on the next line** (`const ids = (xs) =>` followed by the expression) were listed as constants instead of functions.
- **TypeScript/JavaScript names containing `$`** (`function $()`, `const $store = …`, `class $Model`, `interface $Props`, `$init()` methods, `$ref` properties, `$A` enum members) were missing from the map. Identifiers may now contain `$` anywhere.
- **TypeScript generic arrow functions** (`export const identity = <T>(x: T): T => x`, `async <T,>(url: string) => { … }`) were missing from the map; they are now listed with their parameters and return type (as components or hooks where their names say so).
- **CRLF line continuations inside strings** (a `\` at the end of a line in a file with Windows line endings) ended the string early, so a `{` in its next line was counted as code and every later declaration in the file could disappear from the map. This affected every language that shares the comment/string stripper.

## [0.4.0] - 2026-12-02

### Added

- `typesVersions` for TypeScript projects using `moduleResolution: "node"` (node10), which ignores `exports`: `@oxog/codemap/plugins` now resolves to its type declarations there.

### Changed

- Tooling: adopted oxog-standard (ESLint 10 with typescript-eslint type-checked rules, TypeScript 5.9, publint and Are The Types Wrong in `test:package`, managed CI and tag-triggered publish workflows). `engines.node` stays `>=22` (documented in `oxog.enginesReason`); CI tests Node 22 to 26. The built JavaScript is unchanged; the type declarations now carry the package's `@packageDocumentation` comment.

## [0.3.5] - 2026-12-01

### Fixed

- **Function-typed parameters cut the parameter list** (TypeScript, Kotlin, Swift). The list was read up to the first `)`, so `f(cb: (e: Event) => void, x: string)` showed `cb: (e: Event` and lost `x`, and `=>` was taken for a default value. Parameter lists are now matched by balanced parentheses and split at top-level commas: `cb: (e: Event) => void, x: string`. Arrow types are printed as `(a) => b` / `(A) -> B`.
- **TypeScript functions whose type parameters contain a function type** (`debounce<T extends (...args: unknown[]) => unknown>(…)`) were missing from the map, or listed without parameters and with return type `void`; they are now detected with their parameters and return type.
- **TypeScript `{}` in a parameter default** (`f(options = {})`, `m(o: Opts = {})`) ended the function body at the parameter list: `loc` was wrong, and in classes the statements of the method body were listed as methods (e.g. `super`, `return`, or any function call). Bodies now start at the first `{` outside the parameter list. Calls inside arrow-function class properties (`tick = () => { listener(x) }`) are no longer listed as methods either, so methods after them are no longer swallowed.
- **TypeScript constructor parameter properties** (`constructor(private readonly api: Api)`) were dropped from the constructor's parameters.
- **C# parameters**: `int[] xs`, generic types written with spaces (`Dictionary<string, int>`, `Func<int, string>`), tuples, and parameters with a string default value were dropped.
- **Java parameters** with wildcard types (`List<? extends T>`) or annotations with arguments (`@Size(max = 5)`) were dropped.
- **Kotlin, Swift and Dart parameters** with a string default value: the type showed a trailing `=` (Kotlin/Swift) or the parameter was dropped (Dart). Dart named parameters without `required` are now marked optional.

### Changed

- The incremental cache format version was bumped, so the first `--incremental` run after upgrading re-parses every file once.

## [0.3.4] - 2026-12-01

### Fixed

- **Generic arguments in heritage lists.** `extends` / `implements` / base-type lists and type parameter lists were split at every comma, so `implements Map<String, Integer>` became `Map<String` + `Integer>` and `T = Record<string, unknown>` became two generics. In C#, Kotlin, Swift and Python this also showed the wrong base class (e.g. `Repo ← B>` for Kotlin `Base<A, B>()`). Lists are now split at top-level commas only, in TypeScript, Java, C#, Kotlin, Swift, Dart, Python and PHP.
- **Dart classes extending a generic type with a space** (`class Repo extends Base<A, B>`) were missing from the map; they are now detected. Java `extends Base<? super T>` is accepted too.
- **K&R headers spanning several lines.** A class whose `extends` / `implements` / `: Base` clauses continue on later lines with `{` at the end of the last one (`public class Shop` / `extends Base` / `implements Runnable {`) was dropped from the map in Java, C#, TypeScript and the other brace languages; such headers (and method headers continued by `throws` / `where`) are now joined like the Allman form handled in 0.3.2.

### Changed

- The incremental cache format version was bumped, so the first `--incremental` run after upgrading re-parses every file once.

## [0.3.3] - 2026-12-01

### Fixed

- `codemap --watch` could miss a change made right after it printed
  "Initial scan complete. Waiting for changes...": the message was printed
  before the file watcher was started. The watcher now starts first, the
  initial scan runs after it, and the message is printed once both are ready.
  A change made while a slow initial scan is still running is no longer
  overwritten by the older initial map.

## [0.3.2] - 2026-12-01

### Fixed

- **Multi-line declaration headers before an Allman brace.** 0.3.1 only handled a header on one line followed by `{` on the next. A header spread over several lines and then a `{` on its own line was still missed: Java/TypeScript/PHP/Dart `class A` + `extends B` + `implements C`, C#/Swift `class A :` + base types, a Kotlin primary constructor over several lines, Rust `impl<T> Trait` + `for Type`, and functions or methods whose parameter list, return type, `throws` or `where` clause spans several lines (e.g. Prettier's layout for long TypeScript class headers). Such classes were dropped from the map or their methods were lost; they are now detected like single-line headers, with the same line numbers and `loc` values.
- **Java enum constants on one line.** `enum Color { RED, GREEN, BLUE }` produced no constants and `SMALL, MEDIUM, LARGE;` only the first one. All constants are now listed, including ones with arguments (`LOW(1), MID(2)`), class bodies or annotations, and lower-case names.

### Changed

- The incremental cache format version was bumped, so the first `--incremental` run after upgrading re-parses every file once (cached 0.3.1 results came from the older parsers).

## [0.3.1] - 2026-12-01

### Fixed

- **Allman-style braces.** In C#, PHP, Java, TypeScript/JavaScript, Rust, Kotlin, Swift and Dart, a declaration whose opening `{` is on the next line (the usual layout for C# and PHP/PSR-12) was not detected or lost its members: such a Java file produced an empty entry, C#/PHP classes were dropped, and Kotlin/Rust methods were listed as top-level functions. Both brace styles now give the same map.
- **Custom parsers for new file extensions are used.** A parser registered by a plugin (`codemap().use(plugin)` with `registerParser({ name: 'lua', extensions: ['.lua'] })`) was never called because only built-in extensions were scanned. Its extensions are now discovered and its files appear in the map. Replacing a built-in parser by registering one under the language id (e.g. `'typescript'`) works as before; built-in extensions are always handled by their language's parser.
- **`--format=compact,llms-txt` no longer overwrites `map.txt`.** Both formats wrote `.codemap/map.txt`. When both are selected, llms-txt now goes to `.codemap/llms.txt`. File names for a single format are unchanged (`--format=llms-txt` alone still writes `map.txt`).
- **`--help` described `--incremental` as "Only scan git-changed files".** It re-parses only files whose content changed since the last run, using the content-hash cache in `<output>/cache.json`; the help text now says so.
- **`watch.polling`, `watch.interval` and `watch.debounce` from the config file were ignored.** `codemap --watch` now polls the source files every `watch.interval` ms (default 1000) instead of using `fs.watch` when `watch.polling` is true — for network drives and containers where native events are missed — and uses `watch.debounce` unless `--debounce` is given.
- **Go**: standard-library imports (`fmt`, `net/http`) were listed in the internal dependency graph; they are now external dependencies.
- **Java and C#**: a `public` constructor was shown with the modifier as its return type (`.Repo(items: List<T>) → public`).
- **Rust**: trait method return types kept the trailing `;` (`→ Option<String>;`).
- **Ruby**: methods were shown with `→ unknown`; `attr_accessor` / `attr_reader` / `attr_writer` attributes were not listed in the map. They now appear as their accessor methods (`.name()`, `.name=(value)`); `properties` still lists them.
- **TypeScript**: optional interface methods (`stop?(): void`) were not extracted.
- **llms-txt format**: optional properties and parameters lost their `?`, and interface methods were missing. The llms-txt and Markdown formats also no longer print a dangling `→` for constructors; Markdown now lists interface methods too.

### Deprecated

- `tokenCounts` (config and `scan()` option) and `codemap().withTokenCounts()` never had an effect: token estimates are always computed. They are kept as documented no-ops and will be removed in a future major version.

### Changed

- The incremental cache format version was bumped, so the first `--incremental` run after upgrading re-parses every file once (cached 0.3.0 results came from the older parsers).
- `codemap init` no longer writes `tokenCounts: true` into `codemap.config.mjs`.

## 0.3.0 (2026-11-30)

### Fixed

- **`scan()` output now contains the code-analysis sections.** `result.output` was formatted before the analysis ran, so the `REVERSE DEPS`, `CIRCULAR DEPS`, `ORPHAN FILES` and `UNUSED EXPORTS` sections shown in the README never appeared in API results (only in CLI-written files).
- **Watch mode writes the map.** `codemap --watch` reported "Map updated" but never rewrote `.codemap/*`. Changes that arrive while a scan is running are now rescanned instead of dropped, events from the output directory and ignored paths (`node_modules`, `.git`, …) no longer trigger scans, and errors thrown by `change` listeners are reported to `error` listeners instead of being swallowed.
- **`--incremental` works.** It previously re-parsed everything and wrote `cache.json` to `<root>/../.codemap` — outside the project when scanning `.`. The cache now lives in the output directory and stores each file's content hash and parse result; unchanged files are not re-parsed (`stats.incremental` / `stats.changedFiles` report the reuse). The map is identical to a full scan.
- **`--monorepo` / `monorepo: true` works.** Detected workspaces were discarded; results are now attached as `result.workspaces` (per-workspace files, graphs and stats), shown in a `## WORKSPACES` section and included in JSON output.
- **Config files are loaded.** `codemap init` wrote a `codemap.config.ts` that was never read. The CLI now loads `codemap.config.{ts,mts,js,mjs}` (default export) and `init` writes a `codemap.config.mjs`.
- **`.codemapignore` next to the project is honoured** when scanning `./src` (the default); previously only `<root>/.codemapignore` was read, so the file created by `codemap init` had no effect. Root-anchored patterns such as `/generated` now match (they never matched before).
- **Symlink cycles** (e.g. `sub/up -> ..`) no longer make the scanner list every file up to 40 times; each real directory is walked once. Directory walking is iterative.
- **Scans no longer crash** on module names that are `Object.prototype` keys (`import x from 'constructor'`, `'toString'`, `'__proto__'`).
- **Circular-dependency detection is linear.** It restarted a depth-first search from every file (O(V·(V+E)), ~17 s for 3 000 files) and recursed per import (stack overflow on long chains). It is now a single iterative pass; every dependency cycle (strongly connected component) is still reported, but fewer overlapping variants of the same cycle are listed.
- **TypeScript/JavaScript parser**:
  - Generic classes (`class Repo<T extends { id: string }>`), generic or dotted base classes (`extends Base<T>`, `extends React.Component<P>`) and `export default class` were not detected at all.
  - Functions, interfaces and type aliases with nested generics (`<T, U extends Record<string, Array<T>>>`) and `export default function` were not detected.
  - `import React, { useState } from 'react'`, `import d, * as ns from '…'` and side-effect imports (`import './x'`) were ignored, which dropped dependency edges and produced false orphan files.
  - Aliased (`foo as bar`) and inline-type (`type Foo`) imports recorded the wrong name and produced false "unused export" reports.
  - Helpers declared inside function bodies (`const handle = () => {}` in a component) were listed as top-level functions.
  - Overload signatures and `declare function` swallowed the following declaration.
  - A string with a line continuation (`'a\` + newline) shifted all following lines; regex literals containing `/*`, quotes or backticks could hide the rest of the file.
- **Kotlin, Swift, Java (text blocks), C# (raw strings) and Dart** multi-line `"""` / `'''` strings were treated as code, so braces or keywords inside them broke class bodies. **Java and Dart** classes with nested generics (`class Repo<T extends Comparable<T>>`) were not detected; nested generics are now accepted in declarations of all brace-based languages.
- **CLI**: `stats <root>` / `inject <root>` ignored the root; an unknown `--format` silently produced no map (now an error); invalid `--debounce` values became `NaN`; unknown options were ignored (now exit code 2); `hook uninstall` left a stub hook behind and rewrote the user's own hook (it now removes exactly the block it added), and hooks install into worktrees/submodules (`.git` file). Scan/config errors are printed without a stack trace (exit code 1).
- A malformed `.codemaprc` is reported as a `ConfigError` instead of being silently replaced by defaults; an empty format list is rejected.

### Added

- `.cjs` and `.cts` files are scanned with the TypeScript/JavaScript parser.
- Files are listed in a stable, sorted order on every platform, so committed maps do not churn.

### Changed

- Large repositories: file contents are read one at a time during a scan instead of all at once, and kernel setup no longer reads every file just to detect languages.
- Compact, Markdown and llms.txt headers show the scan root relative to the current directory (`# CODEMAP — ./src`, as in the README) instead of an absolute, machine-specific path. JSON output keeps the absolute `root`.
- Import names now record the exported name (`import { foo as bar }` → `foo`), matching what the source module exports.
- `codemap --version` is embedded at build time.
- Packaging: added `./package.json` to `exports`, repository URLs use the repository's casing, lint now covers tests, and `prepublishOnly` runs lint, both typechecks, coverage, the build and a packed-archive check (ESM, CJS, NodeNext types, installed `codemap` bin).

## 0.2.0 (2026-03-14)

### New Languages

- **Kotlin** — `data class`, `sealed class`, `object`, `companion object`, `suspend fun`, extension functions, `typealias`, annotations
- **Swift** — `struct`, `class`, `enum`, `protocol`, `extension`, `func`/`init`/`deinit`, `let`/`var`, `@attribute`
- **Ruby** — `class`, `module`, `def`, `attr_accessor`/`attr_reader`/`attr_writer`, `require`/`include`/`extend`, visibility tracking
- **Dart** — `class` (abstract/sealed/base), `mixin`, `extension`, `enum`, `typedef`, async functions, factory/named constructors, annotations

### Parser Improvements (all 7 existing languages)

- **TypeScript** — Generic constraints preserved (`<T extends Base>` → `['T extends Base']`)
- **Go** — Go 1.18+ generics (`func Map[T any]`, `type Set[T comparable] struct{}`), `const` block extraction
- **Python** — Dataclass field defaults (`= field(default_factory=list)` → `optional: true`)
- **Rust** — Lifetime generics (`<'a, T>` extracted), `where` clause in return type, char literal vs lifetime fix in comment stripper
- **PHP** — Union types (`int|string`), intersection types (`Foo&Bar`), constructor property promotion
- **Java** — Sealed classes/interfaces with `permits` clause, generic bounds extraction for interfaces
- **C#** — Primary constructors (`class Person(string Name, int Age)`), init-only → `readonly: true`

### Infrastructure

- Added `StructInfo.generics` and `TraitInfo.generics` fields to type system
- Ruby comment stripping (`#` + `=begin...=end`) added to comment-stripper
- Extension map expanded: `.kt`, `.kts`, `.swift`, `.rb`, `.dart`
- Token estimation ratios added for 4 new languages

## 0.1.0 (2026-03-14)

### New Features

- **Code Analysis Engine** — Deep structural analysis with 5 new output sections:
  - **Entry Points** (`## ENTRY POINTS`) — Auto-detected from `package.json` (`main`, `bin`, `exports`) and common filenames
  - **Reverse Dependencies** (`## REVERSE DEPS`) — Shows who imports each file (`kernel.ts <- builder.ts, cli.ts, index.ts`)
  - **Circular Dependencies** (`## CIRCULAR DEPS`) — Detects and reports dependency cycles (`A -> B -> C -> A`)
  - **Orphan Files** (`## ORPHAN FILES`) — Files not imported by any other file (dead modules)
  - **Unused Exports** (`## UNUSED EXPORTS`) — Exported symbols that are never imported anywhere in the project
- **Multi-line import/export parsing** — Correctly parses `import { ... }` and `export type { ... }` spanning multiple lines
- New types: `CodeAnalysis`, `UnusedExport` exported from main entry point
- Analysis results included in all output formats (compact, JSON, markdown)

### Bug Fixes

- **Incremental cache** — Was hashing file paths instead of file contents, cache never worked correctly
- **Complexity plugin** — Was reading pre-computed `fn.complexity` values (always 1), now reads actual source files and calculates real cyclomatic complexity
- **Config file loader** — `loadConfigFile()` was dead code that always returned `{}`, now parses JSON-compatible `codemap.config.js` exports
- **`export type` re-exports** — Parser now handles `export type { Foo, Bar } from './types.js'` (previously only `export { ... }`)

### Architecture Improvements

- **`setupKernel()`** — Single entry point for kernel configuration, replaced ~120 lines of duplicated setup code across 4 files (`index.ts`, `builder.ts`, `cli.ts` x2)
- **Single extension map** — `EXTENSION_LANGUAGE_MAP` moved to dedicated `language-map.ts`, eliminating 3 duplicate copies
- **Circular dependency resolved** — Fixed `ignore.ts -> scanner.ts -> registry.ts -> ignore.ts` cycle by extracting extension map to its own module
- **Glob regex caching** — Compiled regex patterns are now cached, avoiding thousands of redundant regex compilations per scan
- **`scanOptionsToConfig` cleanup** — Removed 7 unsafe `as Record<string, unknown>` casts, replaced with spread-based construction

### Performance

- Eliminated double directory scanning — previously every scan traversed the filesystem twice (once for language detection, once for actual parsing)
- Glob pattern regex compilation now cached (O(1) amortized vs O(n*m) previously)

## 0.0.5 (2026-03-14)

- Test/spec/config files excluded by default (`*.test.ts`, `*.spec.ts`, `*.config.ts`, `__tests__/`, `tests/`)
- No `.codemapignore` needed for common exclusions

## 0.0.4 (2026-03-14)

- `init` command now auto-updates `.gitignore` to exclude `.codemap/*` but keep `map.txt`
- Remove self-dependency from package.json
- Improve `.codemapignore` defaults (`*.config.ts`, `tests/`, `examples/`, `docs/`)

## 0.0.3 (2026-03-14)

- Fix CLI bin path for npx compatibility
- Fix ESM builder require() -> import

## 0.0.2 (2026-03-14)

### Features

- Multi-language regex/heuristic parser engine (TypeScript, Go, Python, Rust, PHP, Java, C#)
- Token-optimized compact output format with Unicode symbols
- JSON, Markdown, and llms.txt output formatters
- Micro-kernel plugin architecture with auto-detection
- Chainable builder API and simple `scan()` function
- CLI with watch mode, incremental scanning, and subcommands
- Git pre-commit hook integration
- CLAUDE.md auto-injection
- Monorepo workspace detection
- Cyclomatic complexity scoring
- Token count estimation
- Custom ignore patterns via `.codemapignore`
- Configuration cascade (CLI > config file > package.json > .codemaprc > defaults)
- Zero runtime dependencies

import { Link } from 'react-router-dom'
import { CodeBlock } from '../../components/CodeBlock'

const builderMethods = [
  ['root(path: string)', "Directory to scan. Default './src', resolved against the current directory."],
  ['format(type: FormatType | FormatType[])', "Output format(s). Default 'compact'. The first one becomes result.output."],
  ['ignore(...patterns: string[])', 'Extra ignore patterns (added on each call).'],
  ['languages(langs: LanguageId[])', 'Only scan these languages.'],
  ['incremental()', 'Reuse parse results of unchanged files via .codemap/cache.json in the current directory.'],
  ['withComplexity()', 'Compute per-file complexity scores.'],
  ['withTokenCounts()', 'Deprecated, no effect: token estimates are always computed.'],
  ['monorepo()', 'Detect workspaces and fill result.workspaces.'],
  ['debounce(ms: number)', 'Debounce for watch(). Default 300.'],
  ['use(plugin: CodemapPlugin)', 'Register a custom plugin (see Plugins below).'],
  ['scan(): Promise<ScanResult>', 'Run the scan.'],
  ['watch(): CodemapWatcher', 'Start watching the root; see Watch Mode.'],
]

const pluginHelpers = [
  ['analyzeCode(result: ScanResult): CodeAnalysis', 'Recompute reverse deps, cycles, orphans, unused exports and entry points for a result.'],
  ['calculateComplexity(code: string): number', 'The complexity heuristic used by --complexity, for a source string.'],
  ['detectWorkspaces(rootDir: string): string[]', 'Workspace directories from package.json workspaces or pnpm-workspace.yaml.'],
  ['injectIntoClaudeMd(dir: string, mapContent: string): boolean', 'Write mapContent into dir/CLAUDE.md between the CODEMAP markers.'],
  ['installHook(dir: string): boolean', 'Install the pre-commit hook (false if dir is not a git repository root).'],
  ['uninstallHook(dir: string): boolean', 'Remove the block added by installHook.'],
]

export function APIReference() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-white mb-4">API Reference</h1>
      <p className="text-lg text-slate-300 mb-8">
        Everything exported by <code className="text-sky-400">@oxog/codemap</code> 0.3.2. The package ships ESM and
        CommonJS builds with type definitions and needs Node.js 22 or later. Unlike the CLI, the API returns results
        in memory and does not write map files.
      </p>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Exports</h2>
        <CodeBlock
          code={`// Functions
import { scan, codemap, createPlugin, defineConfig } from '@oxog/codemap'

// Error classes
import { CodemapError, ConfigError, ScanError, ParserError, PluginError } from '@oxog/codemap'

// Types
import type {
  ScanOptions, ScanResult, ScanStats, CodeAnalysis, UnusedExport,
  FileAnalysis, FunctionInfo, ClassInfo, InterfaceInfo, TypeInfo, EnumInfo, ConstantInfo,
  ComponentInfo, HookInfo, StructInfo, TraitInfo, ImportInfo, ExportInfo, PackageInfo,
  ParamInfo, PropertyInfo, CodemapConfig, CodemapPlugin, CodemapContext, CodemapKernel,
  CodemapWatcher, WatchConfig, WatchEvent, FormatType, LanguageId, LanguageParser, OutputFormatter,
} from '@oxog/codemap'`}
          language="typescript"
        />
        <p className="text-slate-300 mt-4">
          Built-in plugins and helpers are exported from <code className="text-sky-400">@oxog/codemap/plugins</code>{' '}
          (see <a href="#plugins-subpath" className="text-sky-400 hover:text-sky-300">below</a>).
        </p>
      </section>

      {/* scan */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">scan(root?, options?)</h2>
        <p className="text-slate-300 mb-4">
          Scans <code className="text-sky-400">root</code> (default <code className="text-sky-400">'./src'</code>) and
          resolves to a <code className="text-sky-400">ScanResult</code>. Settings from{' '}
          <code className="text-sky-400">.codemaprc</code> and <code className="text-sky-400">package.json#codemap</code>{' '}
          in <code className="text-sky-400">process.cwd()</code> are applied first; <code className="text-sky-400">root</code>{' '}
          and <code className="text-sky-400">options</code> override them. Rejects with a{' '}
          <code className="text-sky-400">ScanError</code> when the root has no scannable files and with a{' '}
          <code className="text-sky-400">ConfigError</code> for an invalid format or language.
        </p>
        <CodeBlock
          code={`import { scan } from '@oxog/codemap'

const map = await scan('./src', {
  format: 'json',
  complexity: true,
  ignore: ['**/generated/**'],
  languages: ['typescript'],
})

console.log(map.stats.fileCount, map.stats.totalTokens)
console.log(map.output) // the JSON map as a string`}
          language="typescript"
        />
        <CodeBlock
          code={`interface ScanOptions {
  readonly format?: FormatType | readonly FormatType[] | undefined
  readonly incremental?: boolean | undefined
  readonly complexity?: boolean | undefined
  readonly tokenCounts?: boolean | undefined // deprecated, no effect
  readonly monorepo?: boolean | undefined
  readonly ignore?: readonly string[] | undefined
  readonly languages?: readonly LanguageId[] | undefined
}

type FormatType = 'compact' | 'json' | 'markdown' | 'llms-txt'

type LanguageId =
  | 'typescript' | 'go' | 'python' | 'rust' | 'php' | 'java'
  | 'csharp' | 'kotlin' | 'swift' | 'ruby' | 'dart'`}
          language="typescript"
          filename="types"
        />
      </section>

      {/* ScanResult */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">ScanResult</h2>
        <p className="text-slate-300 mb-4">
          File paths are relative to the scan root with forward slashes. <code className="text-sky-400">dependencyGraph</code>{' '}
          maps each file to the internal import specifiers it uses (as written, e.g.{' '}
          <code className="text-sky-400">'./base.js'</code>); <code className="text-sky-400">externalDeps</code> maps each
          external module to the names imported from it.
        </p>
        <CodeBlock
          code={`interface ScanResult {
  readonly root: string // absolute path
  readonly timestamp: string // ISO 8601
  readonly files: readonly FileAnalysis[]
  readonly dependencyGraph: Readonly<Record<string, readonly string[]>>
  readonly externalDeps: Readonly<Record<string, readonly string[]>>
  readonly stats: ScanStats
  readonly output?: string | undefined // map in the first configured format
  readonly workspaces?: Readonly<Record<string, ScanResult>> | undefined // with monorepo
  readonly analysis?: CodeAnalysis | undefined
}

interface ScanStats {
  readonly fileCount: number
  readonly totalLoc: number
  readonly totalTokens: number // estimated
  readonly languageBreakdown: Readonly<Record<string, number>>
  readonly scanDurationMs: number
  readonly incremental: boolean // true when a previous cache was used
  readonly changedFiles?: number | undefined // files re-parsed in an incremental scan
}

interface CodeAnalysis {
  readonly reverseDeps: Readonly<Record<string, readonly string[]>>
  readonly orphanFiles: readonly string[]
  readonly unusedExports: readonly UnusedExport[]
  readonly circularDeps: ReadonlyArray<readonly string[]>
  readonly entryPoints: readonly string[]
}

interface UnusedExport {
  readonly file: string
  readonly name: string
}

interface FileAnalysis {
  readonly path: string
  readonly language: LanguageId
  readonly loc: number
  readonly estimatedTokens: number
  readonly complexity?: number | undefined
  readonly imports: readonly ImportInfo[]
  readonly exports: readonly ExportInfo[]
  readonly functions: readonly FunctionInfo[]
  readonly classes: readonly ClassInfo[]
  readonly interfaces: readonly InterfaceInfo[]
  readonly types: readonly TypeInfo[]
  readonly enums: readonly EnumInfo[]
  readonly constants: readonly ConstantInfo[]
  readonly components?: readonly ComponentInfo[] | undefined // React
  readonly hooks?: readonly HookInfo[] | undefined // React
  readonly structs?: readonly StructInfo[] | undefined
  readonly traits?: readonly TraitInfo[] | undefined
  readonly packages?: readonly PackageInfo[] | undefined
}`}
          language="typescript"
          filename="types"
        />
        <p className="text-slate-300 mt-4">
          The remaining info types (<code className="text-sky-400">FunctionInfo</code>,{' '}
          <code className="text-sky-400">ClassInfo</code>, <code className="text-sky-400">ImportInfo</code>, …) are
          exported as well; the <Link to="/docs/output" className="text-sky-400 hover:text-sky-300">JSON output</Link>{' '}
          shows a real example of their shape. <code className="text-sky-400">loc</code> counts non-blank lines that do
          not start with a comment marker.
        </p>
      </section>

      {/* Builder */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">codemap() Builder</h2>
        <p className="text-slate-300 mb-4">
          Chainable configuration. The builder does not read any config file; everything comes from its methods.
        </p>
        <CodeBlock
          code={`import { codemap } from '@oxog/codemap'

const map = await codemap()
  .root('./src')
  .format(['compact', 'json'])
  .ignore('**/*.generated.ts', '**/fixtures/**')
  .languages(['typescript', 'go'])
  .incremental()
  .withComplexity()
  .scan()

console.log(map.stats.incremental, map.stats.changedFiles)`}
          language="typescript"
        />
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold">Method</th>
                <th className="py-3 text-white font-semibold">Description</th>
              </tr>
            </thead>
            <tbody>
              {builderMethods.map(([method, description]) => (
                <tr key={method} className="border-b border-slate-700 align-top">
                  <td className="py-3 pr-4 font-mono text-sky-400 whitespace-nowrap">{method}</td>
                  <td className="py-3 text-slate-300">{description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Watch */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Watch Mode</h2>
        <p className="text-slate-300 mb-4">
          <code className="text-sky-400">watch()</code> starts watching the root (using Node's{' '}
          <code className="text-sky-400">fs.watch</code>) and rescans after changes, debounced. It does not run an
          initial scan, and it does not write files — handle the new map in the <code className="text-sky-400">change</code>{' '}
          listener. Changes that arrive during a scan trigger another scan afterwards.
        </p>
        <CodeBlock
          code={`import { writeFileSync } from 'node:fs'
import { codemap } from '@oxog/codemap'

const watcher = codemap().root('./src').debounce(300).watch()

watcher.on('change', (event) => {
  writeFileSync('map.txt', event.map.output ?? '')
  console.log(\`\${event.changedFiles.length} file(s) changed, ~\${event.map.stats.totalTokens} tokens\`)
})

watcher.on('error', (error) => {
  console.error('scan failed:', error.message)
})

process.on('SIGINT', () => watcher.close())`}
          language="typescript"
        />
        <CodeBlock
          code={`interface CodemapWatcher {
  on(event: 'change', listener: (event: WatchEvent) => void): void
  on(event: 'error', listener: (error: Error) => void): void
  close(): void
}

interface WatchEvent {
  readonly changedFiles: readonly string[] // paths relative to the root
  readonly map: ScanResult
  readonly timestamp: string
}`}
          language="typescript"
          filename="types"
        />
      </section>

      {/* Plugins */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Plugins</h2>
        <p className="text-slate-300 mb-4">
          A plugin is an object with a <code className="text-sky-400">name</code>, a{' '}
          <code className="text-sky-400">version</code> and an <code className="text-sky-400">install(kernel)</code>{' '}
          function, plus optional lifecycle hooks. <code className="text-sky-400">createPlugin()</code> returns it
          unchanged and only adds typing. Custom plugins are used through the builder's{' '}
          <code className="text-sky-400">use()</code>; the CLI has no plugin option.
        </p>
        <CodeBlock
          code={`import { codemap, createPlugin } from '@oxog/codemap'

// Report the three largest files after every scan.
const largestFiles = createPlugin({
  name: 'largest-files',
  version: '1.0.0',
  install() {},
  onScanComplete(result) {
    const top = [...result.files].sort((a, b) => b.loc - a.loc).slice(0, 3)
    for (const file of top) console.log(\`\${file.path}: \${file.loc} LOC\`)
  },
})

await codemap().root('./src').use(largestFiles).scan()`}
          language="typescript"
          filename="largest-files.ts"
        />
        <p className="text-slate-300 mt-6 mb-4">
          Custom plugins are installed after the built-in ones, so registering a formatter or parser under a
          built-in name replaces it:
        </p>
        <CodeBlock
          code={`import { codemap, createPlugin } from '@oxog/codemap'

// Replace the built-in "compact" formatter with a one-line-per-file list.
const fileList = createPlugin({
  name: 'file-list',
  version: '1.0.0',
  install(kernel) {
    kernel.registerFormatter({
      name: 'compact',
      extension: 'txt',
      format: (result) => result.files.map((f) => \`\${f.path} (\${f.loc} LOC)\`).join('\\n'),
    })
  },
})

const map = await codemap().root('./src').use(fileList).scan()
console.log(map.output)`}
          language="typescript"
          filename="file-list.ts"
        />
        <div className="p-4 bg-slate-800 rounded-lg border border-slate-700 text-slate-300 text-sm my-6">
          <strong className="text-white">Parsers:</strong> a parser registered under one of the{' '}
          <Link to="/docs/languages" className="text-sky-400 hover:text-sky-300">language ids</Link> (e.g.{' '}
          <code className="text-sky-400">name: 'python'</code>) replaces that language's parser for all of its
          extensions. A parser with a new name adds its extensions to the scan: files with those extensions are
          found and passed to it. Built-in extensions (<code className="text-sky-400">.ts</code>,{' '}
          <code className="text-sky-400">.go</code>, …) always go to their language's parser.
        </div>
        <CodeBlock
          code={`import { codemap, createPlugin, type FileAnalysis } from '@oxog/codemap'

// Map .lua files: list their top-level functions.
const lua = createPlugin({
  name: 'lua',
  version: '1.0.0',
  install(kernel) {
    kernel.registerParser({
      name: 'lua',
      extensions: ['.lua'],
      parse: (content, filePath): FileAnalysis => ({
        path: filePath,
        // Languages outside the built-in LanguageId union need a cast
        language: 'lua' as FileAnalysis['language'],
        loc: content.split('\n').length,
        estimatedTokens: Math.ceil(content.length / 4),
        functions: [...content.matchAll(/^function\s+(\w+)/gm)].map((m) => ({
          name: m[1] ?? '',
          params: [],
          returnType: '',
          exported: true,
          loc: 1,
        })),
        imports: [], exports: [], classes: [], interfaces: [], types: [], enums: [], constants: [],
      }),
    })
  },
})

const map = await codemap().root('./src').use(lua).scan()
console.log(map.stats.languageBreakdown) // includes lua: <number of .lua files>`}
          language="typescript"
          filename="lua-parser.ts"
        />
        <CodeBlock
          code={`interface CodemapPlugin<TContext = CodemapContext> {
  readonly name: string
  readonly version: string
  readonly dependencies?: readonly string[] | undefined // names of plugins that must be installed first
  install: (kernel: CodemapKernel<TContext>) => void
  onInit?: ((context: TContext) => void | Promise<void>) | undefined
  onScanComplete?: ((result: ScanResult) => void | Promise<void>) | undefined
  onDestroy?: (() => void | Promise<void>) | undefined
  onError?: ((error: Error) => void) | undefined
}

interface CodemapKernel<TContext = CodemapContext> {
  registerParser(parser: LanguageParser): void
  registerFormatter(formatter: OutputFormatter): void
  getParser(name: string): LanguageParser | undefined
  getParserForExtension(ext: string): LanguageParser | undefined
  getFormatter(name: string): OutputFormatter | undefined
  listParsers(): readonly LanguageParser[]
  listFormatters(): readonly OutputFormatter[]
  emit(event: KernelEvent, ...args: unknown[]): void
  on(event: KernelEvent, listener: (...args: unknown[]) => void): void
  off(event: KernelEvent, listener: (...args: unknown[]) => void): void
  getConfig(): CodemapConfig
}

interface LanguageParser {
  readonly name: string
  readonly extensions: readonly string[]
  parse: (content: string, filePath: string) => FileAnalysis
}

interface OutputFormatter {
  readonly name: string
  readonly extension: string
  format: (result: ScanResult, options?: Record<string, unknown>) => string
}`}
          language="typescript"
          filename="types"
        />
        <p className="text-slate-300 mt-4">
          Kernel events: <code className="text-sky-400">scan:start</code>, <code className="text-sky-400">scan:file</code>{' '}
          (relative path), <code className="text-sky-400">scan:error</code> (path, error — the file is kept with an
          empty analysis), <code className="text-sky-400">scan:complete</code> (result),{' '}
          <code className="text-sky-400">plugin:registered</code>, <code className="text-sky-400">plugin:unregistered</code>.
          The <code className="text-sky-400">KernelEvent</code> type itself is not exported.
        </p>
      </section>

      {/* defineConfig */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">defineConfig(config)</h2>
        <p className="text-slate-300 mb-4">
          Takes a <code className="text-sky-400">Partial&lt;CodemapConfig&gt;</code>, validates format and language
          names (throwing a <code className="text-sky-400">ConfigError</code>) and returns it. Meant for{' '}
          <code className="text-sky-400">codemap.config.ts</code>; see{' '}
          <Link to="/docs/configuration" className="text-sky-400 hover:text-sky-300">Configuration</Link> for all
          options.
        </p>
        <CodeBlock
          code={`import { defineConfig } from '@oxog/codemap'

export default defineConfig({
  root: './src',
  format: ['compact', 'markdown'],
  complexity: true,
})`}
          language="typescript"
          filename="codemap.config.ts"
        />
      </section>

      {/* Errors */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Errors</h2>
        <p className="text-slate-300 mb-4">
          All errors extend <code className="text-sky-400">CodemapError</code>, which has a machine-readable{' '}
          <code className="text-sky-400">code</code> and an optional <code className="text-sky-400">context</code> object.
        </p>
        <div className="overflow-x-auto mb-4">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold">Class</th>
                <th className="py-3 pr-4 text-white font-semibold">code</th>
                <th className="py-3 text-white font-semibold">Thrown for</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['ScanError', 'SCAN_ERROR', 'No scannable files in the root (context.root).'],
                ['ConfigError', 'CONFIG_ERROR', 'Invalid format or language, empty format list, malformed .codemaprc or config file.'],
                ['PluginError', 'PLUGIN_ERROR', 'Duplicate plugin name, missing dependency, or install() throwing (pluginName).'],
                ['ParserError', 'PARSER_ERROR', 'Available for parser plugins (filePath, language); the scanner itself catches parse errors.'],
              ].map(([name, code, when]) => (
                <tr key={name} className="border-b border-slate-700 align-top">
                  <td className="py-3 pr-4 font-mono text-sky-400">{name}</td>
                  <td className="py-3 pr-4 font-mono text-slate-300">{code}</td>
                  <td className="py-3 text-slate-300">{when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CodeBlock
          code={`import { scan, CodemapError, ScanError } from '@oxog/codemap'

try {
  await scan('./does-not-exist')
} catch (err) {
  if (err instanceof ScanError) {
    console.error(err.code, err.message) // SCAN_ERROR No scannable files found in root directory
  } else if (err instanceof CodemapError) {
    console.error(err.code, err.context)
  } else {
    throw err
  }
}`}
          language="typescript"
        />
      </section>

      {/* Plugins subpath */}
      <section className="mb-12" id="plugins-subpath">
        <h2 className="text-2xl font-bold text-white mb-4">@oxog/codemap/plugins</h2>
        <p className="text-slate-300 mb-4">
          The built-in plugins and the helpers the CLI uses. Each <code className="text-sky-400">create…Plugin()</code>{' '}
          factory returns a <code className="text-sky-400">CodemapPlugin</code>: the parsers (
          <code className="text-sky-400">createTypescriptParserPlugin</code>, <code className="text-sky-400">createGoParserPlugin</code>,
          … <code className="text-sky-400">createDartParserPlugin</code>), the formatters (
          <code className="text-sky-400">createCompactFormatterPlugin</code>, <code className="text-sky-400">createJsonFormatterPlugin</code>,{' '}
          <code className="text-sky-400">createMarkdownFormatterPlugin</code>, <code className="text-sky-400">createLlmsTxtFormatterPlugin</code>)
          and the feature plugins (<code className="text-sky-400">createCodeAnalysisPlugin</code>,{' '}
          <code className="text-sky-400">createComplexityPlugin</code>, <code className="text-sky-400">createIgnorePlugin</code>,{' '}
          <code className="text-sky-400">createIncrementalPlugin</code>, <code className="text-sky-400">createMonorepoPlugin</code>,{' '}
          <code className="text-sky-400">createGitHooksPlugin</code>, <code className="text-sky-400">createClaudeMdPlugin</code>).
          The registry functions <code className="text-sky-400">getCorePlugins</code>,{' '}
          <code className="text-sky-400">autoDetectPlugins</code>, <code className="text-sky-400">getFormatterPlugins</code> and{' '}
          <code className="text-sky-400">getFeaturePlugins</code> are exported too. The helpers:
        </p>
        <div className="overflow-x-auto mb-4">
          <table className="w-full text-left text-sm">
            <tbody>
              {pluginHelpers.map(([signature, description]) => (
                <tr key={signature} className="border-b border-slate-700 align-top">
                  <td className="py-3 pr-4 font-mono text-sky-400">{signature}</td>
                  <td className="py-3 text-slate-300">{description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CodeBlock
          code={`import { scan } from '@oxog/codemap'
import { injectIntoClaudeMd, calculateComplexity } from '@oxog/codemap/plugins'

const map = await scan('./src')
injectIntoClaudeMd(process.cwd(), map.output ?? '')

console.log(calculateComplexity('if (a && b) { x() } else if (c) { y() }')) // 5`}
          language="typescript"
        />
      </section>
    </div>
  )
}

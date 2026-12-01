import { Link } from 'react-router-dom'
import { CodeBlock } from '../../components/CodeBlock'

const configOptions = [
  ['root', 'string', "'./src'", 'Directory to scan. Relative paths are resolved against the current directory.'],
  ['output', 'string', "'.codemap'", 'Directory the CLI writes map files, stats.json and cache.json into.'],
  ['format', 'FormatType | FormatType[]', "'compact'", "One or more of 'compact', 'json', 'markdown', 'llms-txt'. The first one is used for result.output."],
  ['languages', 'LanguageId[]', 'all', 'Only scan files of these languages (see Supported Languages for the ids).'],
  ['ignore', 'string[]', '[]', 'Extra ignore patterns, added to the built-in list and .codemapignore.'],
  ['incremental', 'boolean', 'false', 'Reuse parse results for unchanged files via <output>/cache.json.'],
  ['complexity', 'boolean', 'false', 'Compute a heuristic complexity score per file (see the --complexity flag).'],
  ['monorepo', 'boolean', 'false', 'Detect workspaces and attach per-workspace results.'],
  ['tokenCounts', 'boolean', 'true', 'Deprecated, no effect: token estimates are always computed.'],
  ['watch', 'WatchConfig', '—', 'Settings for codemap --watch: debounce, polling, interval (see Watch Mode below). Does not start watching by itself.'],
]

const builtInIgnores = [
  'node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'coverage', '.codemap',
  '__pycache__', '.pytest_cache', 'target', 'vendor', 'bin', 'obj', '.idea', '.vscode', '.DS_Store', 'Thumbs.db',
  '*.min.js', '*.min.css', '*.map', '*.lock', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', '*.d.ts',
  '*.test.ts', '*.test.tsx', '*.test.js', '*.test.jsx', '*.spec.ts', '*.spec.tsx', '*.spec.js', '*.spec.jsx',
  '*.stories.tsx', '*.stories.ts', '__tests__', '__mocks__', 'tests', 'test', '*.config.ts', '*.config.js',
  '*.config.mjs', '*.config.mts',
]

export function Configuration() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-white mb-4">Configuration</h1>
      <p className="text-lg text-slate-300 mb-8">
        Most projects need no configuration. When you want to change the root, the formats or what gets scanned,
        put the settings in a config file next to <code className="text-sky-400">package.json</code>.
      </p>

      {/* Sources */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Where Settings Come From</h2>
        <p className="text-slate-300 mb-4">
          The CLI reads configuration from the <strong className="text-white">current directory</strong>. Later
          sources override earlier ones:
        </p>
        <ol className="list-decimal list-inside text-slate-300 space-y-2 mb-4">
          <li>Built-in defaults</li>
          <li><code className="text-sky-400">.codemaprc</code> (JSON)</li>
          <li>The <code className="text-sky-400">"codemap"</code> field of <code className="text-sky-400">package.json</code></li>
          <li>
            <code className="text-sky-400">codemap.config.ts</code>, <code className="text-sky-400">.mts</code>,{' '}
            <code className="text-sky-400">.js</code> or <code className="text-sky-400">.mjs</code> (the first one found,
            in that order; its default export is used)
          </li>
          <li>Command-line flags</li>
        </ol>
        <p className="text-slate-300 mb-4">
          <code className="text-sky-400">codemap.config.ts</code> is loaded with Node's built-in TypeScript type
          stripping, which needs Node 22.18 or later; on older Node 22 releases use{' '}
          <code className="text-sky-400">codemap.config.mjs</code> (what <code className="text-sky-400">codemap init</code>{' '}
          creates). A config file that fails to load, a malformed <code className="text-sky-400">.codemaprc</code> or
          an invalid format/language name stops the CLI with exit code 1.
        </p>
        <div className="p-4 bg-slate-800 rounded-lg border border-slate-700 text-slate-300 text-sm">
          <strong className="text-white">Library differences.</strong>{' '}
          <code className="text-sky-400">scan()</code> reads <code className="text-sky-400">.codemaprc</code> and{' '}
          <code className="text-sky-400">package.json#codemap</code> from <code className="text-sky-400">process.cwd()</code>,
          but never executes config modules; its <code className="text-sky-400">root</code> argument and options take
          precedence. The <code className="text-sky-400">codemap()</code> builder reads no config files at all.
        </div>
      </section>

      {/* Config file */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Config File</h2>
        <p className="text-slate-300 mb-4">
          <code className="text-sky-400">defineConfig()</code> gives type checking and validates format and language
          names when the file is loaded:
        </p>
        <CodeBlock
          code={`import { defineConfig } from '@oxog/codemap'

export default defineConfig({
  root: './src',
  output: '.codemap',
  format: ['compact', 'json'],
  ignore: ['**/generated/**'],
  incremental: true,
  complexity: true,
})`}
          language="typescript"
          filename="codemap.config.ts"
        />
        <p className="text-slate-300 mt-6 mb-4">
          The same settings as plain JSON, either in <code className="text-sky-400">.codemaprc</code>:
        </p>
        <CodeBlock
          code={`{
  "root": "./src",
  "format": ["compact", "json"],
  "complexity": true
}`}
          language="json"
          filename=".codemaprc"
        />
        <p className="text-slate-300 mt-6 mb-4">or in <code className="text-sky-400">package.json</code>:</p>
        <CodeBlock
          code={`{
  "name": "my-app",
  "codemap": {
    "root": "./lib",
    "format": "markdown"
  }
}`}
          language="json"
          filename="package.json"
        />
      </section>

      {/* Options */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Options</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold">Option</th>
                <th className="py-3 pr-4 text-white font-semibold">Type</th>
                <th className="py-3 pr-4 text-white font-semibold">Default</th>
                <th className="py-3 text-white font-semibold">Description</th>
              </tr>
            </thead>
            <tbody>
              {configOptions.map(([name, type, def, description]) => (
                <tr key={name} className="border-b border-slate-700 align-top">
                  <td className="py-3 pr-4 font-mono text-sky-400">{name}</td>
                  <td className="py-3 pr-4 font-mono text-slate-400">{type}</td>
                  <td className="py-3 pr-4 font-mono text-slate-400 whitespace-nowrap">{def}</td>
                  <td className="py-3 text-slate-300">{description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ignoring files */}
      {/* Watch */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Watch Mode</h2>
        <p className="text-slate-300 mb-4">
          <code className="text-sky-400">codemap --watch</code> uses Node's recursive{' '}
          <code className="text-sky-400">fs.watch</code>. On file systems where native change events are unreliable
          (network drives, some containers and VMs), turn on polling: the source files under the root are checked
          every <code className="text-sky-400">interval</code> milliseconds.
        </p>
        <CodeBlock
          code={`export default {
  watch: {
    debounce: 300,   // ms to wait after the last change (--debounce overrides it)
    polling: true,   // poll instead of fs.watch
    interval: 1000,  // polling interval in ms (default 1000)
  },
}`}
          language="javascript"
          filename="codemap.config.mjs"
        />
        <p className="text-slate-300 mt-4">
          The builder's <code className="text-sky-400">watch()</code> method always uses{' '}
          <code className="text-sky-400">fs.watch</code>, with the debounce set by{' '}
          <code className="text-sky-400">.debounce(ms)</code>.
        </p>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Ignoring Files</h2>
        <p className="text-slate-300 mb-4">
          Only files with a <Link to="/docs/languages" className="text-sky-400 hover:text-sky-300">supported extension</Link>{' '}
          are scanned. These names and patterns are always skipped:
        </p>
        <div className="flex flex-wrap gap-2 mb-6">
          {builtInIgnores.map((pattern) => (
            <code key={pattern} className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-slate-300">
              {pattern}
            </code>
          ))}
        </div>
        <p className="text-slate-300 mb-4">
          Note that this includes directories named <code className="text-sky-400">bin</code>,{' '}
          <code className="text-sky-400">build</code>, <code className="text-sky-400">vendor</code>,{' '}
          <code className="text-sky-400">test</code> and <code className="text-sky-400">tests</code>, and{' '}
          <code className="text-sky-400">*.config.*</code> files.
        </p>
        <p className="text-slate-300 mb-4">
          Add your own patterns in a <code className="text-sky-400">.codemapignore</code> file — in the current
          directory (where <code className="text-sky-400">codemap init</code> creates it) and/or in the scan root — or
          with the <code className="text-sky-400">ignore</code> option. The syntax follows .gitignore:{' '}
          <code className="text-sky-400">*</code>, <code className="text-sky-400">**</code>,{' '}
          <code className="text-sky-400">?</code>, <code className="text-sky-400">[abc]</code>,{' '}
          <code className="text-sky-400">!negation</code>, a trailing <code className="text-sky-400">/</code> for
          directories and a leading <code className="text-sky-400">/</code> to anchor a pattern to the directory of the
          ignore file.
        </p>
        <CodeBlock
          code={`# .codemapignore
*.generated.ts
fixtures/
/src/utils/*.ts
!/src/utils/strings.ts`}
          language="bash"
          filename=".codemapignore"
        />
      </section>
    </div>
  )
}

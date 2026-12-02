import { Link } from 'react-router-dom'
import { CodeBlock } from '../../components/CodeBlock'

const helpOutput = `@oxog/codemap - AST-based codebase structure extractor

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
and .codemaprc in the current directory; flags override it.`

const commands = [
  {
    name: 'codemap [root]',
    description: (
      <>
        Scans <code className="text-sky-400">root</code> (default <code className="text-sky-400">./src</code>, or{' '}
        <code className="text-sky-400">root</code> from the config), writes every configured format plus{' '}
        <code className="text-sky-400">stats.json</code> into the output directory (default{' '}
        <code className="text-sky-400">.codemap/</code>) and prints a one-line summary.
      </>
    ),
  },
  {
    name: 'codemap inject [root]',
    description: (
      <>
        Scans and writes the output files like a plain run, then puts the compact map into{' '}
        <code className="text-sky-400">CLAUDE.md</code> in the current directory between{' '}
        <code className="text-sky-400">&lt;!-- CODEMAP:START --&gt;</code> /{' '}
        <code className="text-sky-400">&lt;!-- CODEMAP:END --&gt;</code> markers. CLAUDE.md always gets the
        compact format, whatever <code className="text-sky-400">--format</code> says.
      </>
    ),
  },
  {
    name: 'codemap hook install',
    description: (
      <>
        Adds a pre-commit hook that runs <code className="text-sky-400">npx @oxog/codemap</code> and{' '}
        <code className="text-sky-400">git add .codemap/map.txt</code>. An existing hook is kept and the block is
        appended. Run it from the repository root (the directory that contains <code className="text-sky-400">.git</code>,
        which may be a file in worktrees and submodules); elsewhere it prints an error and exits with 1.
      </>
    ),
  },
  {
    name: 'codemap hook uninstall',
    description: (
      <>
        Removes the block added by <code className="text-sky-400">hook install</code>; the hook file is deleted only
        if nothing else is left in it.
      </>
    ),
  },
  {
    name: 'codemap init',
    description: (
      <>
        Creates <code className="text-sky-400">.codemapignore</code> and{' '}
        <code className="text-sky-400">codemap.config.mjs</code> in the current directory (skipping files that
        already exist), and adds a <code className="text-sky-400">.codemap/*</code> /{' '}
        <code className="text-sky-400">!.codemap/map.txt</code> entry to an existing{' '}
        <code className="text-sky-400">.gitignore</code>.
      </>
    ),
  },
  {
    name: 'codemap stats [root]',
    description: (
      <>
        Runs a scan (and writes the output files, like a plain run), then prints file, line and estimated token
        counts, the scan time and the number of files per language.
      </>
    ),
  },
]

const options = [
  {
    flag: '--format=<list>',
    description: (
      <>
        Comma-separated list of <code className="text-sky-400">compact</code>, <code className="text-sky-400">json</code>,{' '}
        <code className="text-sky-400">markdown</code>, <code className="text-sky-400">llms-txt</code>. The value can
        also follow as a separate argument (<code className="text-sky-400">--format json</code>). An unknown name is an
        error. Default: <code className="text-sky-400">compact</code>.
      </>
    ),
  },
  {
    flag: '--watch, -w',
    description: (
      <>
        Scans once, then rescans whenever a file under the root changes and rewrites the output files. Changes in
        the output directory and in ignored paths do not trigger a rescan. Stop with Ctrl+C. Only applies to the
        plain scan, not to <code className="text-sky-400">inject</code> or <code className="text-sky-400">stats</code>.
        Uses <code className="text-sky-400">fs.watch</code>; with{' '}
        <code className="text-sky-400">watch: {'{'} polling: true {'}'}</code> in the config file it polls the source
        files every <code className="text-sky-400">watch.interval</code> ms (default 1000) instead (see{' '}
        <Link to="/docs/configuration" className="text-sky-400 hover:text-sky-300">Configuration</Link>).
      </>
    ),
  },
  {
    flag: '--incremental, -i',
    description: (
      <>
        Keeps a cache of each file's content hash and parse result in{' '}
        <code className="text-sky-400">&lt;output&gt;/cache.json</code>; files whose content has not changed since the
        previous run are not parsed again. The map is the same as a full scan.{' '}
        <code className="text-sky-400">stats.json</code> then reports <code className="text-sky-400">"incremental": true</code>{' '}
        and <code className="text-sky-400">changedFiles</code>. Git is not used.
      </>
    ),
  },
  {
    flag: '--full',
    description: (
      <>
        Turns incremental mode off for this run, even if the config enables it.
      </>
    ),
  },
  {
    flag: '--complexity',
    description: (
      <>
        Adds a complexity score per file, shown as <code className="text-sky-400">[C:n]</code> in the compact map. It
        is a heuristic: 1 plus the number of branching keywords and operators (<code className="text-sky-400">if</code>,{' '}
        <code className="text-sky-400">else</code>, <code className="text-sky-400">case</code>,{' '}
        <code className="text-sky-400">for</code>, <code className="text-sky-400">while</code>,{' '}
        <code className="text-sky-400">catch</code>, <code className="text-sky-400">&amp;&amp;</code>,{' '}
        <code className="text-sky-400">||</code>, <code className="text-sky-400">?</code>, …) in the file.
      </>
    ),
  },
  {
    flag: '--monorepo',
    description: (
      <>
        Detects npm/yarn/pnpm workspaces under the root and adds per-workspace results (a{' '}
        <code className="text-sky-400">## WORKSPACES</code> section in the compact map). Scan the workspace root, e.g.{' '}
        <code className="text-sky-400">codemap . --monorepo</code>.
      </>
    ),
  },
  {
    flag: '--debounce=<ms>',
    description: (
      <>
        Delay in milliseconds before a watch-mode rescan (default: <code className="text-sky-400">watch.debounce</code>{' '}
        from the config, otherwise 300). Must be a whole number.
      </>
    ),
  },
  { flag: '--help, -h', description: <>Prints the help text and exits.</> },
  { flag: '--version, -v', description: <>Prints the version (<code className="text-sky-400">0.5.0</code>) and exits.</> },
]

export function CLIReference() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-white mb-4">CLI Reference</h1>
      <p className="text-lg text-slate-300 mb-8">
        The <code className="text-sky-400">codemap</code> command, as of version 0.4.0. Run it from the project
        directory: config files, <code className="text-sky-400">CLAUDE.md</code>, git hooks and the default output
        directory are all resolved against the current directory.
      </p>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">codemap --help</h2>
        <CodeBlock code={helpOutput} language="text" filename="codemap --help" />
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Commands</h2>
        <div className="space-y-6">
          {commands.map((cmd) => (
            <div key={cmd.name}>
              <h3 className="text-lg font-semibold text-sky-400 font-mono mb-2">{cmd.name}</h3>
              <p className="text-slate-300">{cmd.description}</p>
            </div>
          ))}
        </div>
        <p className="text-slate-300 mt-6">
          A first argument that is not a command name is the scan root. Scan options (
          <code className="text-sky-400">--format</code>, <code className="text-sky-400">--incremental</code>,{' '}
          <code className="text-sky-400">--full</code>, <code className="text-sky-400">--complexity</code>,{' '}
          <code className="text-sky-400">--monorepo</code>) apply to the plain scan, <code className="text-sky-400">inject</code>{' '}
          and <code className="text-sky-400">stats</code>.
        </p>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Options</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold whitespace-nowrap">Option</th>
                <th className="py-3 text-white font-semibold">Description</th>
              </tr>
            </thead>
            <tbody>
              {options.map((opt) => (
                <tr key={opt.flag} className="border-b border-slate-700 align-top">
                  <td className="py-3 pr-4 font-mono text-sky-400 whitespace-nowrap">{opt.flag}</td>
                  <td className="py-3 text-slate-300">{opt.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-slate-300 mt-4">
          Other settings (<code className="text-sky-400">output</code>, <code className="text-sky-400">ignore</code>,{' '}
          <code className="text-sky-400">languages</code>) have no flag; set them in a{' '}
          <Link to="/docs/configuration" className="text-sky-400 hover:text-sky-300">config file</Link>.
        </p>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Output Files</h2>
        <p className="text-slate-300 mb-4">
          Each format is written to <code className="text-sky-400">&lt;output&gt;/map.&lt;extension&gt;</code>:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold">Format</th>
                <th className="py-3 text-white font-semibold">File</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['compact', 'map.txt'],
                ['json', 'map.json'],
                ['markdown', 'map.md'],
                ['llms-txt', 'map.txt (llms.txt when compact is also selected)'],
                ['(always)', 'stats.json'],
                ['(with --incremental)', 'cache.json'],
              ].map(([format, file]) => (
                <tr key={format} className="border-b border-slate-700">
                  <td className="py-3 pr-4 font-mono text-sky-400">{format}</td>
                  <td className="py-3 font-mono text-slate-300">{file}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-slate-300 mt-4">
          With <code className="text-sky-400">--format=compact,llms-txt</code> the compact map goes to{' '}
          <code className="text-sky-400">map.txt</code> and the llms-txt output to{' '}
          <code className="text-sky-400">llms.txt</code>. On its own, llms-txt is written to{' '}
          <code className="text-sky-400">map.txt</code> (as in 0.3.0).
        </p>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Exit Codes</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold">Code</th>
                <th className="py-3 text-white font-semibold">Meaning</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-700 align-top">
                <td className="py-3 pr-4 font-mono text-sky-400">0</td>
                <td className="py-3 text-slate-300">Success.</td>
              </tr>
              <tr className="border-b border-slate-700 align-top">
                <td className="py-3 pr-4 font-mono text-sky-400">1</td>
                <td className="py-3 text-slate-300">
                  Scan or configuration error, printed as <code className="text-sky-400">Error: …</code> — for
                  example no scannable files in the root, an unknown format name, an invalid config file or{' '}
                  <code className="text-sky-400">.codemaprc</code>. Also returned when{' '}
                  <code className="text-sky-400">hook install</code> / <code className="text-sky-400">uninstall</code> fails.
                </td>
              </tr>
              <tr className="border-b border-slate-700 align-top">
                <td className="py-3 pr-4 font-mono text-sky-400">2</td>
                <td className="py-3 text-slate-300">
                  Usage error — an unknown option, <code className="text-sky-400">--format</code> without a value, an
                  invalid <code className="text-sky-400">--debounce</code>, or <code className="text-sky-400">hook</code>{' '}
                  without <code className="text-sky-400">install</code>/<code className="text-sky-400">uninstall</code>.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <CodeBlock
          code={`$ codemap --bogus
Unknown option: --bogus
Run \`codemap --help\` for usage.          # exit code 2

$ codemap --format=yaml
Error: Invalid format type: yaml          # exit code 1

$ codemap ./nope
Error: No scannable files found in root directory   # exit code 1`}
          language="text"
        />
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Examples</h2>
        <CodeBlock
          code={`# Scan ./src (default) and write .codemap/map.txt
npx codemap

# Another root, JSON and Markdown output
npx codemap ./lib --format=json,markdown

# Re-parse only files whose content changed since the last run
npx codemap --incremental

# Complexity scores
npx codemap --complexity

# Rewrite the map on every change, 500 ms debounce
npx codemap --watch --debounce=500

# Monorepo: scan the workspace root
npx codemap . --monorepo

# Counts for another root
npx codemap stats ./lib`}
          language="bash"
        />
        <p className="text-slate-300 mt-4">
          See <Link to="/examples" className="text-sky-400 hover:text-sky-300">Examples</Link> for the real output of
          these commands on a sample project.
        </p>
      </section>
    </div>
  )
}

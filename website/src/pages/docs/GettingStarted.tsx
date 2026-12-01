import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { CodeBlock } from '../../components/CodeBlock'

const nextSteps = [
  { to: '/docs/cli', title: 'CLI Reference', text: 'Every command, flag and exit code.' },
  { to: '/docs/configuration', title: 'Configuration', text: 'Config files, options and ignore rules.' },
  { to: '/docs/output', title: 'Output Formats', text: 'Compact, JSON, Markdown, llms.txt and the symbol legend.' },
  { to: '/docs/api', title: 'API Reference', text: 'scan(), the builder, watch mode and plugins.' },
]

export function GettingStarted() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-white mb-4">Getting Started</h1>
      <p className="text-lg text-slate-300 mb-8">
        CodeMap reads your source files and writes a compact outline of them: exported functions with
        their signatures, classes and methods, interfaces, types, enums, constants, and how the files import
        each other. The outline is meant to be read by an LLM before it opens any source file.
      </p>

      {/* Installation */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Installation</h2>
        <p className="text-slate-300 mb-4">
          CodeMap needs <strong className="text-white">Node.js 22 or later</strong> and has no runtime dependencies.
          Install it as a dev dependency:
        </p>
        <CodeBlock code="npm install --save-dev @oxog/codemap" language="bash" />
        <p className="text-slate-400 text-sm mt-2">
          Or with yarn: <code className="text-sky-400">yarn add -D @oxog/codemap</code>
        </p>
        <p className="text-slate-400 text-sm">
          Or with pnpm: <code className="text-sky-400">pnpm add -D @oxog/codemap</code>
        </p>
        <p className="text-slate-300 mt-4">
          The package installs a <code className="text-sky-400">codemap</code> command. Without installing,
          you can run it with <code className="text-sky-400">npx @oxog/codemap</code>.
        </p>
      </section>

      {/* First map */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Your First Map</h2>
        <p className="text-slate-300 mb-4">
          Run <code className="text-sky-400">codemap</code> in the project directory. With no arguments it scans{' '}
          <code className="text-sky-400">./src</code>; pass another directory to scan that instead.
        </p>
        <CodeBlock
          code={`npx codemap
# Scan complete: 8 files | 57 LOC | ~480 tokens | 7ms

npx codemap .        # scan the whole project instead of ./src`}
          language="bash"
        />
        <p className="text-slate-300 mt-4 mb-4">It writes two files into <code className="text-sky-400">.codemap/</code>:</p>
        <ul className="list-disc list-inside text-slate-300 space-y-2 mb-4">
          <li>
            <code className="text-sky-400">map.txt</code> — the map in the compact format (other formats are
            written as <code className="text-sky-400">map.json</code> / <code className="text-sky-400">map.md</code>, see{' '}
            <Link to="/docs/output" className="text-sky-400 hover:text-sky-300">Output Formats</Link>)
          </li>
          <li>
            <code className="text-sky-400">stats.json</code> — file count, lines, estimated tokens, per-language
            file counts and scan duration
          </li>
        </ul>
        <p className="text-slate-300">
          Dependency folders, build output, tests and similar files are skipped by default; see{' '}
          <Link to="/docs/configuration" className="text-sky-400 hover:text-sky-300">Configuration</Link> for the
          full list and for <code className="text-sky-400">.codemapignore</code>.
        </p>
      </section>

      {/* Init */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Set Up a Project</h2>
        <p className="text-slate-300 mb-4">
          <code className="text-sky-400">codemap init</code> creates a starting configuration:
        </p>
        <CodeBlock
          code={`npx codemap init
# Created .codemapignore
# Created codemap.config.mjs
# Updated .gitignore`}
          language="bash"
        />
        <p className="text-slate-300 mt-4">
          The <code className="text-sky-400">.gitignore</code> entry ignores everything in{' '}
          <code className="text-sky-400">.codemap/</code> except <code className="text-sky-400">map.txt</code>, so the
          map can be committed for assistants that read the repository. Existing files are left untouched, and{' '}
          <code className="text-sky-400">.gitignore</code> is only updated if it already exists and does not mention{' '}
          <code className="text-sky-400">.codemap</code> yet.
        </p>
      </section>

      {/* AI assistants */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Keep It in Front of Your Assistant</h2>
        <p className="text-slate-300 mb-4">
          <code className="text-sky-400">codemap inject</code> scans, writes the usual files, and puts the compact
          map into <code className="text-sky-400">CLAUDE.md</code> between{' '}
          <code className="text-sky-400">&lt;!-- CODEMAP:START --&gt;</code> and{' '}
          <code className="text-sky-400">&lt;!-- CODEMAP:END --&gt;</code> markers. Running it again replaces only
          that block; if the file has no block yet, the map is appended (or the file is created).
        </p>
        <CodeBlock
          code={`npx codemap inject
# Map injected into CLAUDE.md.

npx codemap hook install
# Pre-commit hook installed.`}
          language="bash"
        />
        <p className="text-slate-300 mt-4">
          The pre-commit hook runs <code className="text-sky-400">npx @oxog/codemap</code> and stages{' '}
          <code className="text-sky-400">.codemap/map.txt</code> on every commit.{' '}
          <code className="text-sky-400">codemap hook uninstall</code> removes exactly the block it added.
        </p>
      </section>

      {/* Library */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Use It from Code</h2>
        <p className="text-slate-300 mb-4">
          The same scanner is available as a library. <code className="text-sky-400">scan()</code> returns the
          result in memory; it does not write map files.
        </p>
        <CodeBlock
          code={`import { scan } from '@oxog/codemap'

const map = await scan('./src', { complexity: true })

console.log(map.output) // compact map text
for (const file of map.files) {
  console.log(file.path, file.loc, file.complexity)
}`}
          language="typescript"
          filename="map.ts"
        />
      </section>

      {/* Next Steps */}
      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Next Steps</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {nextSteps.map((step) => (
            <Link
              key={step.to}
              to={step.to}
              className="p-4 bg-slate-800 rounded-lg border border-slate-700 hover:border-sky-500/50 transition-colors group"
            >
              <h3 className="text-lg font-semibold text-white mb-2 flex items-center gap-2">
                {step.title}
                <ArrowRight className="w-4 h-4 text-sky-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              </h3>
              <p className="text-slate-400 text-sm">{step.text}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}

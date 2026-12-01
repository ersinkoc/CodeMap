import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Languages,
  FileText,
  Package,
  GitBranch,
  RefreshCw,
  Eye,
  Boxes,
  Bot,
  ArrowRight,
  Check,
  Copy,
} from 'lucide-react'
import { useState } from 'react'
import { CodeBlock } from '../components/CodeBlock'
import { GITHUB_URL, PACKAGE_NAME } from '../components/links'

const features = [
  {
    icon: Languages,
    title: '11 Languages',
    description: 'TypeScript/JavaScript, Go, Python, Rust, PHP, Java, C#, Kotlin, Swift, Ruby and Dart.',
  },
  {
    icon: FileText,
    title: '4 Output Formats',
    description: 'Compact text (default), JSON, Markdown and llms.txt.',
  },
  {
    icon: Package,
    title: 'Zero Dependencies',
    description: 'No runtime dependencies. The parsers are hand-written scanners, not a compiler.',
  },
  {
    icon: GitBranch,
    title: 'Code Analysis',
    description: 'Dependency graph, reverse deps, circular deps, orphan files and unused exports.',
  },
  {
    icon: RefreshCw,
    title: 'Incremental',
    description: 'A content-hash cache in .codemap/cache.json skips re-parsing unchanged files.',
  },
  {
    icon: Eye,
    title: 'Watch Mode',
    description: 'Rewrites the map files in .codemap/ whenever a source file changes.',
  },
  {
    icon: Boxes,
    title: 'Monorepos',
    description: 'Detects npm, yarn and pnpm workspaces and reports per-workspace results.',
  },
  {
    icon: Bot,
    title: 'CLAUDE.md & Git Hook',
    description: 'Inject the map into CLAUDE.md, or regenerate it in a pre-commit hook.',
  },
]

const cliCode = `npm install --save-dev @oxog/codemap

# Map ./src (the default root) into .codemap/map.txt
npx codemap

# Map the whole project, writing compact text and JSON
npx codemap . --format=compact,json`

const apiCode = `import { scan } from '@oxog/codemap'

const map = await scan('./src')

console.log(map.output)                 // the compact map as a string
console.log(map.stats.fileCount)        // number of files parsed
console.log(map.analysis?.orphanFiles)  // files nobody imports`

const sampleOutput = `# CODEMAP — ./src
# Generated: 2026-12-01 | Files: 8 | LOC: 57 | ~480 tokens

## FILES

━━ routes/api.ts (11L) [~78T]
  ƒ createRouter(users: UserService) → Router
  ◇ Router
    .listen(port: number)

━━ services/user.ts (10L) [~99T]
  ◆ UserService ← BaseService<User> (7L)
    .async create(name: string) → Promise<User>

━━ utils/strings.ts (7L) [~68T]
  ƒ slugify(input: string) → string
  ƒ oldHelper(s: string) → string

## REVERSE DEPS (who imports me?)
  services/user.ts ← index.ts, routes/api.ts
  utils/strings.ts ← services/user.ts, utils/dates.ts

## CIRCULAR DEPS
  ⟳ utils/dates.ts → utils/strings.ts → utils/dates.ts

## ORPHAN FILES (not imported by anyone)
  ⚠ utils/legacy.ts

## UNUSED EXPORTS (exported but never imported)
  ⚠ utils/strings.ts: oldHelper`

export function Home() {
  const [installCopied, setInstallCopied] = useState(false)
  const installCommand = `npm install --save-dev ${PACKAGE_NAME}`

  const handleCopyInstall = async () => {
    await navigator.clipboard.writeText(installCommand)
    setInstallCopied(true)
    setTimeout(() => setInstallCopied(false), 2000)
  }

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden">
        {/* Background gradient */}
        <div className="absolute inset-0 bg-gradient-to-br from-sky-500/10 via-transparent to-purple-500/10" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 md:py-32 relative">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="text-center"
          >
            <h1 className="text-4xl md:text-6xl font-bold text-white mb-6">
              Give Your LLM a{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 to-purple-400">
                Map
              </span>
            </h1>
            <p className="text-xl text-slate-300 max-w-2xl mx-auto mb-8">
              CodeMap scans a codebase and writes a compact structural map — signatures, classes,
              types and the dependency graph — so an AI assistant can find its way around without
              reading every source file.
            </p>

            {/* Install command */}
            <div className="flex justify-center mb-8">
              <div className="flex items-center bg-slate-800 rounded-lg border border-slate-700 overflow-hidden max-w-full">
                <code className="px-4 py-3 text-slate-300 text-sm sm:text-base overflow-x-auto whitespace-nowrap">
                  {installCommand}
                </code>
                <button
                  onClick={handleCopyInstall}
                  aria-label="Copy install command"
                  className="px-4 py-3 bg-slate-700 hover:bg-slate-600 transition-colors text-slate-300"
                >
                  {installCopied ? <Check className="w-5 h-5 text-green-400" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* CTA Buttons */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                to="/docs/getting-started"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-sky-500 hover:bg-sky-400 text-white font-medium rounded-lg transition-colors"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/examples"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-slate-700 hover:bg-slate-600 text-white font-medium rounded-lg transition-colors"
              >
                See Real Output
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-24 bg-slate-800/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-center mb-16"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
              What It Does
            </h2>
            <p className="text-lg text-slate-300 max-w-2xl mx-auto">
              One command produces a map you can commit, paste into a prompt or inject into
              CLAUDE.md. The same engine is available as a TypeScript library.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
                className="p-6 bg-slate-900 rounded-xl border border-slate-700 hover:border-sky-500/50 transition-colors"
              >
                <feature.icon className="w-10 h-10 text-sky-400 mb-4" />
                <h3 className="text-lg font-semibold text-white mb-2">{feature.title}</h3>
                <p className="text-slate-400 text-sm">{feature.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Quick Start: CLI */}
      <section className="py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="min-w-0"
            >
              <h2 className="text-3xl font-bold text-white mb-4">Quick Start: CLI</h2>
              <p className="text-slate-300 mb-6">
                Run it in a project directory. The map is written to <code className="text-sky-400">.codemap/map.txt</code>,
                with scan statistics in <code className="text-sky-400">.codemap/stats.json</code>. Requires Node.js 22 or later.
              </p>
              <CodeBlock code={cliCode} language="bash" filename="terminal" />
              <p className="text-slate-300 mt-6 mb-4">
                The right-hand map is real output for a small sample project (trimmed). Each file lists its
                exports with signatures; the sections after the files come from the import graph.
              </p>
              <ul className="space-y-3 mb-6">
                {[
                  'Functions, classes, interfaces, types, enums and constants',
                  'Who imports each file, and dependency cycles',
                  'Files and exports that nothing imports',
                  'Estimated token count per file',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-slate-300">
                    <Check className="w-5 h-5 text-green-400 flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                to="/docs/cli"
                className="inline-flex items-center gap-2 text-sky-400 hover:text-sky-300 font-medium"
              >
                CLI reference
                <ArrowRight className="w-4 h-4" />
              </Link>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="min-w-0"
            >
              <CodeBlock code={sampleOutput} language="text" filename=".codemap/map.txt" />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Quick Start: API */}
      <section className="py-24 bg-slate-800/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="order-2 lg:order-1 min-w-0"
            >
              <CodeBlock code={apiCode} language="typescript" filename="map.ts" />
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="order-1 lg:order-2"
            >
              <h2 className="text-3xl font-bold text-white mb-4">Quick Start: Library</h2>
              <p className="text-slate-300 mb-6">
                <code className="text-sky-400">scan()</code> returns the parsed files, the dependency graph,
                statistics, the code-analysis results and the formatted map. ESM and CommonJS builds with
                type definitions are included.
              </p>
              <ul className="space-y-3 mb-6">
                {[
                  'scan(root, options) for one-off scans',
                  'codemap() builder for chained configuration',
                  'Watch API with change and error events',
                  'Plugins can replace a parser or formatter',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-slate-300">
                    <Check className="w-5 h-5 text-green-400 flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                to="/docs/api"
                className="inline-flex items-center gap-2 text-sky-400 hover:text-sky-300 font-medium"
              >
                API reference
                <ArrowRight className="w-4 h-4" />
              </Link>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Size */}
      <section className="py-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="p-8 bg-slate-900 rounded-xl border border-slate-700"
          >
            <h2 className="text-2xl font-bold text-white mb-4">How much smaller?</h2>
            <p className="text-slate-300 mb-4">
              It depends on the code. Measured on CodeMap's own <code className="text-sky-400">src/</code>{' '}
              (44 TypeScript files, about 389 KB), the compact map is about 41 KB — roughly{' '}
              <span className="text-white font-semibold">9–10× smaller</span>. Most of the saving comes from
              leaving out function bodies, so files with little logic (type-only modules, tiny projects) shrink
              much less; for the 8-file sample above the map is about as long as the source.
            </p>
            <p className="text-slate-400 text-sm">
              Token counts in the map are estimates from character counts (about 3.3–4 characters per token
              depending on the language), not output of a real tokenizer.
            </p>
          </motion.div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 bg-slate-800/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-center"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
              Ready to Map Your Code?
            </h2>
            <p className="text-lg text-slate-300 max-w-2xl mx-auto mb-8">
              Install CodeMap, run it once, and commit <code className="text-sky-400">.codemap/map.txt</code>{' '}
              so your assistant always has an up-to-date overview.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                to="/docs/getting-started"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-sky-500 hover:bg-sky-400 text-white font-medium rounded-lg transition-colors"
              >
                Read the Docs
              </Link>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-slate-700 hover:bg-slate-600 text-white font-medium rounded-lg transition-colors"
              >
                View on GitHub
              </a>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  )
}

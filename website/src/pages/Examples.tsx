import { useState } from 'react'
import { motion } from 'framer-motion'
import { CodeBlock } from '../components/CodeBlock'

interface ExampleStep {
  label: string | null
  language: string
  filename: string
  code: string
}

interface Example {
  id: string
  title: string
  description: string
  steps: ExampleStep[]
}

// Every command and output below was produced by running @oxog/codemap 0.3.0
// on the sample project shown in the first example. Outputs are copied
// verbatim unless a label says they were shortened.
const examples: Example[] = [
  {
    id: "scan",
    title: "Map a Project",
    description: "Scan a small mixed TypeScript/Go/Python project with complexity scores.",
    steps: [
      {
        label: "The sample project",
        language: "text",
        filename: "tree",
        code: `shop-api/
├── package.json          { "main": "./src/index.ts", ... }
├── src/
│   ├── index.ts
│   ├── models/user.ts
│   ├── routes/api.ts
│   ├── services/base.ts
│   ├── services/user.ts
│   └── utils/
│       ├── dates.ts      (imports strings.ts)
│       ├── legacy.ts     (imported by nothing)
│       └── strings.ts    (imports dates.ts)
└── worker/
    ├── health.go
    └── jobs.py`,
      },
      {
        label: "Run it on the whole project",
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap . --complexity
Scan complete: 10 files | 85 LOC | ~647 tokens | 9ms`,
      },
      {
        label: "Result",
        language: "text",
        filename: ".codemap/map.txt",
        code: `# CODEMAP — .
# Generated: 2026-12-01 | Files: 10 | LOC: 85 | ~647 tokens

## EXTERNAL DEPS
  dataclasses: dataclass, field
  json: json

## FILES

━━ src/index.ts (7L) [~73T] [C:1]
  ƒ async main(port: number) → Promise<void>

━━ src/models/user.ts (10L) [~47T] [C:2]
  ◇ User { id: string, name: string, email?: string }
  τ UserRole = 'admin' | 'member'
  ε Status [Active, Disabled]

━━ src/routes/api.ts (11L) [~78T] [C:1]
  ƒ createRouter(users: UserService) → Router
  ◇ Router
    .listen(port: number)

━━ src/services/base.ts (6L) [~59T] [C:1]
  abstract ◆ BaseService (7L)
    .async getById(id: string) → Promise<T | undefined>

━━ src/services/user.ts (10L) [~99T] [C:1]
  ◆ UserService ← BaseService<User> (7L)
    .async create(name: string) → Promise<User>

━━ src/utils/dates.ts (4L) [~35T] [C:1]
  ƒ formatDate(d: Date) → string

━━ src/utils/legacy.ts (2L) [~21T] [C:1]
  ƒ deprecatedFn()
  κ LEGACY_FLAG

━━ src/utils/strings.ts (7L) [~68T] [C:1]
  ƒ slugify(input: string) → string
  ƒ oldHelper(s: string) → string

━━ worker/health.go (13L) [~58T] [C:1]
  ƒ NewChecker(url: string) → *Checker
  ✦ Checker
    .Ping() → error
  π worker

━━ worker/jobs.py (15L) [~109T] [C:2]
  ƒ load(path: str) → list[Job]
  ∂dataclass ◆ Job (4L)
  ◆ Queue (6L)
    .__init__(name: str) → None
    .async push(job: Job) → bool


## DEPENDENCY GRAPH
  src/index.ts → ./routes/api.js, ./services/user.js
  src/routes/api.ts → ../services/user.js
  src/services/user.ts → ./base.js, ../models/user.js, ../utils/strings.js
  src/utils/dates.ts → ./strings.js
  src/utils/strings.ts → ./dates.js
  worker/health.go → net/http

## ENTRY POINTS
  ▶ src/index.ts

## REVERSE DEPS (who imports me?)
  src/models/user.ts ← src/services/user.ts
  src/routes/api.ts ← src/index.ts
  src/services/base.ts ← src/services/user.ts
  src/services/user.ts ← src/index.ts, src/routes/api.ts
  src/utils/dates.ts ← src/utils/strings.ts
  src/utils/strings.ts ← src/services/user.ts, src/utils/dates.ts

## CIRCULAR DEPS
  ⟳ src/utils/dates.ts → src/utils/strings.ts → src/utils/dates.ts

## ORPHAN FILES (not imported by anyone)
  ⚠ src/utils/legacy.ts
  ⚠ worker/health.go
  ⚠ worker/jobs.py

## UNUSED EXPORTS (exported but never imported)
  ⚠ src/models/user.ts: UserRole, Status
  ⚠ src/routes/api.ts: Router
  ⚠ src/utils/legacy.ts: deprecatedFn, LEGACY_FLAG
  ⚠ src/utils/strings.ts: oldHelper
  ⚠ worker/health.go: NewChecker
  ⚠ worker/jobs.py: load, Job, Queue`,
      },
    ],
  },
  {
    id: "stats",
    title: "Project Stats",
    description: "Counts per language without opening the map.",
    steps: [
      {
        label: null,
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap stats .
Files: 10
Lines: 85
Tokens: ~647
Scan time: 9ms
Languages:
  typescript: 8 files
  go: 1 files
  python: 1 files`,
      },
    ],
  },
  {
    id: "incremental",
    title: "Incremental Scans",
    description: "Only changed files are parsed again.",
    steps: [
      {
        label: "First run: no cache yet, everything is parsed and .codemap/cache.json is written",
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap --incremental
Scan complete: 8 files | 57 LOC | ~480 tokens | 7ms
$ cat .codemap/stats.json
{
  "fileCount": 8,
  "totalLoc": 57,
  "totalTokens": 480,
  "languageBreakdown": {
    "typescript": 8
  },
  "scanDurationMs": 7,
  "incremental": false
}`,
      },
      {
        label: "Second run, nothing changed",
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap --incremental
Scan complete: 8 files | 57 LOC | ~480 tokens | 2ms
$ cat .codemap/stats.json
{
  "fileCount": 8,
  "totalLoc": 57,
  "totalTokens": 480,
  "languageBreakdown": {
    "typescript": 8
  },
  "scanDurationMs": 2,
  "incremental": true,
  "changedFiles": 0
}`,
      },
      {
        label: "After editing one file",
        language: "bash",
        filename: "terminal",
        code: `$ echo "export const RETRIES = 3;" >> src/utils/legacy.ts
$ npx codemap --incremental
Scan complete: 8 files | 58 LOC | ~488 tokens | 4ms
$ cat .codemap/stats.json
{
  "fileCount": 8,
  "totalLoc": 58,
  "totalTokens": 488,
  "languageBreakdown": {
    "typescript": 8
  },
  "scanDurationMs": 4,
  "incremental": true,
  "changedFiles": 1
}`,
      },
    ],
  },
  {
    id: "setup",
    title: "Set Up for an AI Assistant",
    description: "Config, git hook and CLAUDE.md in three commands.",
    steps: [
      {
        label: null,
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap init
Created .codemapignore
Created codemap.config.mjs
Updated .gitignore
$ npx codemap hook install
Pre-commit hook installed.
$ npx codemap inject
Map injected into CLAUDE.md.`,
      },
      {
        label: "Lines appended to .gitignore",
        language: "text",
        filename: ".gitignore",
        code: `# Codemap (keep map.txt for LLM access)
.codemap/*
!.codemap/map.txt`,
      },
      {
        label: "CLAUDE.md (middle of the map omitted). The [C:1] scores appear because the generated codemap.config.mjs sets complexity: true.",
        language: "text",
        filename: "CLAUDE.md",
        code: `<!-- CODEMAP:START -->
## Codebase Map
Always read this map before opening source files. Only open files you need to edit.

# CODEMAP — ./src
# Generated: 2026-12-01 | Files: 8 | LOC: 57 | ~480 tokens

## FILES

━━ index.ts (7L) [~73T] [C:1]
  ƒ async main(port: number) → Promise<void>
  …
  ⚠ utils/strings.ts: oldHelper


### Symbol Legend
ƒ Function  ◆ Class  ◇ Interface  τ Type  ε Enum  ⚛ Component  🪝 Hook
<!-- CODEMAP:END -->`,
      },
    ],
  },
  {
    id: "monorepo",
    title: "Monorepo Workspaces",
    description: "Per-workspace totals for an npm workspaces project.",
    steps: [
      {
        label: "Root package.json",
        language: "json",
        filename: "package.json",
        code: `{"name":"mono","private":true,"workspaces":["packages/*"]}`,
      },
      {
        label: null,
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap . --monorepo
Scan complete: 2 files | 3 LOC | ~25 tokens | 4ms`,
      },
      {
        label: "Result",
        language: "text",
        filename: ".codemap/map.txt",
        code: `# CODEMAP — .
# Generated: 2026-12-01 | Files: 2 | LOC: 3 | ~25 tokens

## EXTERNAL DEPS
  @m/a: a

## FILES

━━ packages/a/src/index.ts (1L) [~6T]
  κ a

━━ packages/b/src/index.ts (2L) [~19T]
  ƒ b() → number


## WORKSPACES
  packages/a (1 files, 1L, ~6T)
  packages/b (1 files, 2L, ~19T)`,
      },
    ],
  },
  {
    id: "watch",
    title: "Watch Mode",
    description: "Keep .codemap/ up to date while you edit.",
    steps: [
      {
        label: "One file was edited while watching, then Ctrl+C (path shortened)",
        language: "bash",
        filename: "terminal",
        code: `$ npx codemap --watch --debounce=200
Watching /path/to/shop-api/src for changes...
Initial scan complete. Waiting for changes...
Map updated: 1 file(s) changed | ~493 tokens

Watcher closed.`,
      },
    ],
  },
  {
    id: "library",
    title: "Code Analysis from Code",
    description: "Read cycles, orphans and unused exports with scan().",
    steps: [
      {
        label: null,
        language: "typescript",
        filename: "analyze.ts",
        code: `import { scan } from '@oxog/codemap'

const map = await scan('./src')

console.log(\`\${map.stats.fileCount} files, \${map.stats.totalLoc} LOC\`)
console.log('cycles: ', map.analysis?.circularDeps)
console.log('orphans:', map.analysis?.orphanFiles)
console.log('unused: ', map.analysis?.unusedExports.map((u) => \`\${u.file}#\${u.name}\`))`,
      },
      {
        label: "Output, run in the sample project",
        language: "text",
        filename: "output",
        code: `8 files, 57 LOC
cycles:  [ [ 'utils/dates.ts', 'utils/strings.ts', 'utils/dates.ts' ] ]
orphans: [ 'utils/legacy.ts' ]
unused:  [
  'models/user.ts#UserRole',
  'models/user.ts#Status',
  'routes/api.ts#Router',
  'utils/legacy.ts#deprecatedFn',
  'utils/legacy.ts#LEGACY_FLAG',
  'utils/strings.ts#oldHelper'
]`,
      },
    ],
  },
  {
    id: "watch-api",
    title: "Watch from Code",
    description: "Rebuild a map file from a script with the watch API.",
    steps: [
      {
        label: null,
        language: "typescript",
        filename: "watch.ts",
        code: `import { writeFileSync } from 'node:fs'
import { codemap } from '@oxog/codemap'

const watcher = codemap().root('./src').debounce(300).watch()

watcher.on('change', (event) => {
  writeFileSync('map.txt', event.map.output ?? '')
  console.log(\`\${event.changedFiles.length} file(s) changed, ~\${event.map.stats.totalTokens} tokens\`)
})

watcher.on('error', (error) => {
  console.error('scan failed:', error.message)
})

process.on('SIGINT', () => watcher.close())`,
      },
      {
        label: "Output after two files were edited, then Ctrl+C",
        language: "text",
        filename: "output",
        code: `2 file(s) changed, ~487 tokens`,
      },
    ],
  },]

export function Examples() {
  const [activeExample, setActiveExample] = useState(examples[0].id)

  const currentExample = examples.find((e) => e.id === activeExample)!

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <h1 className="text-4xl font-bold text-white mb-4">Examples</h1>
        <p className="text-lg text-slate-300 mb-8">
          Real runs of CodeMap 0.3.0 on a small sample project — the commands and their actual output.
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Example List */}
          <div className="lg:col-span-1">
            <nav className="space-y-1">
              {examples.map((example) => (
                <button
                  key={example.id}
                  onClick={() => setActiveExample(example.id)}
                  className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${
                    activeExample === example.id
                      ? 'bg-sky-500/10 text-sky-400 border border-sky-500/50'
                      : 'text-slate-300 hover:bg-slate-800 border border-transparent'
                  }`}
                >
                  <div className="font-medium">{example.title}</div>
                  <div className="text-sm text-slate-400 mt-1">{example.description}</div>
                </button>
              ))}
            </nav>
          </div>

          {/* Code Display */}
          <div className="lg:col-span-3 min-w-0">
            <motion.div
              key={activeExample}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3 }}
            >
              <h2 className="text-2xl font-bold text-white mb-2">{currentExample.title}</h2>
              <p className="text-slate-300 mb-4">{currentExample.description}</p>
              {currentExample.steps.map((step, index) => (
                <div key={`${currentExample.id}-${index}`} className="mb-6">
                  {step.label && <p className="text-slate-300 text-sm mb-1">{step.label}</p>}
                  <CodeBlock code={step.code} language={step.language} filename={step.filename} />
                </div>
              ))}
            </motion.div>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

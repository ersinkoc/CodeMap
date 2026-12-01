import { Link } from 'react-router-dom'
import { CodeBlock } from '../../components/CodeBlock'

// All outputs below are real output of `codemap` 0.3.1 for the sample project
// used on the Examples page (only trimmed where noted).

const compactOutput = `# CODEMAP — ./src
# Generated: 2026-12-01 | Files: 8 | LOC: 57 | ~480 tokens

## FILES

━━ index.ts (7L) [~73T]
  ƒ async main(port: number) → Promise<void>

━━ models/user.ts (10L) [~47T]
  ◇ User { id: string, name: string, email?: string }
  τ UserRole = 'admin' | 'member'
  ε Status [Active, Disabled]

━━ routes/api.ts (11L) [~78T]
  ƒ createRouter(users: UserService) → Router
  ◇ Router
    .listen(port: number)

━━ services/base.ts (6L) [~59T]
  abstract ◆ BaseService (7L)
    .async getById(id: string) → Promise<T | undefined>

━━ services/user.ts (10L) [~99T]
  ◆ UserService ← BaseService<User> (7L)
    .async create(name: string) → Promise<User>

━━ utils/dates.ts (4L) [~35T]
  ƒ formatDate(d: Date) → string

━━ utils/legacy.ts (2L) [~21T]
  ƒ deprecatedFn()
  κ LEGACY_FLAG

━━ utils/strings.ts (7L) [~68T]
  ƒ slugify(input: string) → string
  ƒ oldHelper(s: string) → string


## DEPENDENCY GRAPH
  index.ts → ./routes/api.js, ./services/user.js
  routes/api.ts → ../services/user.js
  services/user.ts → ./base.js, ../models/user.js, ../utils/strings.js
  utils/dates.ts → ./strings.js
  utils/strings.ts → ./dates.js

## ENTRY POINTS
  ▶ index.ts

## REVERSE DEPS (who imports me?)
  models/user.ts ← services/user.ts
  routes/api.ts ← index.ts
  services/base.ts ← services/user.ts
  services/user.ts ← index.ts, routes/api.ts
  utils/dates.ts ← utils/strings.ts
  utils/strings.ts ← services/user.ts, utils/dates.ts

## CIRCULAR DEPS
  ⟳ utils/dates.ts → utils/strings.ts → utils/dates.ts

## ORPHAN FILES (not imported by anyone)
  ⚠ utils/legacy.ts

## UNUSED EXPORTS (exported but never imported)
  ⚠ models/user.ts: UserRole, Status
  ⚠ routes/api.ts: Router
  ⚠ utils/legacy.ts: deprecatedFn, LEGACY_FLAG
  ⚠ utils/strings.ts: oldHelper`

const markdownOutput = `# Codemap — ./src

> Generated: 2026-12-01 | Files: 8 | LOC: 57 | ~480 tokens

## Files

### \`index.ts\`

> 7 lines | ~73 tokens

- ƒ \`async main(port: number) → Promise<void>\`

### \`models/user.ts\`

> 10 lines | ~47 tokens

- ◇ **Interface** \`User\`
  - \`id: string\`
  - \`name: string\`
  - \`email?: string\`
- τ **Type** \`UserRole\` = \`'admin' | 'member'\`
- ε **Enum** \`Status\` [Active, Disabled]

### \`routes/api.ts\`

> 11 lines | ~78 tokens

- ◇ **Interface** \`Router\`
  - \`listen(port: number) → void\`
- ƒ \`createRouter(users: UserService) → Router\`

### \`services/base.ts\`

> 6 lines | ~59 tokens

- ◆ **Class** \`BaseService\` *(abstract)*
  - + \`async getById(id: string) → Promise<T | undefined>\``

const jsonOutput = `{
  "root": "/path/to/shop-api/src",
  "timestamp": "2026-12-01T01:20:31.842Z",
  "stats": {
    "fileCount": 8,
    "totalLoc": 57,
    "totalTokens": 480,
    "languageBreakdown": {
      "typescript": 8
    },
    "scanDurationMs": 6,
    "incremental": false
  },
  "externalDeps": {},
  "files": [
    {
      "path": "services/user.ts",
      "language": "typescript",
      "loc": 10,
      "estimatedTokens": 99,
      "imports": [
        {
          "from": "./base.js",
          "names": [
            "BaseService"
          ],
          "kind": "internal",
          "isTypeOnly": false
        }
      ],
      "exports": [],
      "functions": [],
      "classes": [
        {
          "name": "UserService",
          "extends": "BaseService<User>",
          "methods": [
            {
              "name": "create",
              "params": [
                {
                  "name": "name",
                  "type": "string",
                  "optional": false
                }
              ],
              "returnType": "Promise<User>",
              "exported": true,
              "async": true,
              "static": false,
              "scope": "public",
              "loc": 5
            }
          ],
          "properties": [],
          "exported": true,
          "abstract": false,
          "loc": 7
        }
      ],
      "interfaces": [],
      "types": [],
      "enums": [],
      "constants": []
    }
  ],
  "dependencyGraph": {
    "services/user.ts": [
      "./base.js",
      "../models/user.js",
      "../utils/strings.js"
    ]
  },
  "analysis": {
    "reverseDeps": {
      "services/user.ts": [
        "index.ts",
        "routes/api.ts"
      ]
    },
    "orphanFiles": [
      "utils/legacy.ts"
    ],
    "unusedExports": [
      {
        "file": "models/user.ts",
        "name": "UserRole"
      }
    ],
    "circularDeps": [
      [
        "utils/dates.ts",
        "utils/strings.ts",
        "utils/dates.ts"
      ]
    ],
    "entryPoints": [
      "index.ts"
    ]
  }
}`

const llmsOutput = `# Codebase Map

> Structural map of ./src
> 8 files | 57 LOC | ~480 tokens
> Generated: 2026-12-01

## Structure

### index.ts
7 lines, ~73 tokens

- Function: async main(port: number) → Promise<void>

### models/user.ts
10 lines, ~47 tokens

- Interface: User { id: string, name: string, email?: string }
- Type: UserRole = 'admin' | 'member'
- Enum: Status [Active, Disabled]

### routes/api.ts
11 lines, ~78 tokens

- Interface: Router {  }
  - listen(port: number) → void
- Function: createRouter(users: UserService) → Router

### services/base.ts
6 lines, ~59 tokens

- Class: BaseService
  - async getById(id: string) → Promise<T | undefined>`

const legend = [
  ['ƒ', 'Function'],
  ['◆', 'Class (prefixed with abstract when abstract)'],
  ['◇', 'Interface'],
  ['τ', 'Type alias'],
  ['ε', 'Enum'],
  ['κ', 'Constant'],
  ['⚛', 'React component'],
  ['🪝', 'React hook'],
  ['✦', 'Struct (Go, Rust, C#, Swift)'],
  ['Δ', 'Trait (Rust, PHP) or mixin (Dart)'],
  ['π', 'Package / namespace'],
  ['∂', 'Decorator / annotation'],
  ['↗', 'Re-export'],
  ['←', 'extends (or embeds)'],
  ['⊳', 'implements'],
  ['.name', 'Method or member (indented under its class)'],
  ['(7L)', 'Lines of code'],
  ['[~99T]', 'Estimated tokens'],
  ['[C:3]', 'Complexity score (with --complexity)'],
  ['▶', 'Entry point'],
  ['⟳', 'Circular dependency'],
  ['⚠', 'Orphan file / unused export'],
]

export function OutputFormats() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-white mb-4">Output Formats</h1>
      <p className="text-lg text-slate-300 mb-8">
        Four formats are built in. The CLI writes each requested format to the output directory; the library
        returns the first one as <code className="text-sky-400">result.output</code>.
      </p>

      <div className="overflow-x-auto mb-12">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="py-3 pr-4 text-white font-semibold">Format</th>
              <th className="py-3 pr-4 text-white font-semibold">File</th>
              <th className="py-3 text-white font-semibold">Use</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['compact', 'map.txt', 'Default. The densest format, meant for LLM context.'],
              ['markdown', 'map.md', 'For people: readable on GitHub.'],
              ['json', 'map.json', 'The full scan result, for tools.'],
              ['llms-txt', 'map.txt', 'Plain-text layout in the style of llms.txt. Written to llms.txt instead when compact is also selected.'],
            ].map(([format, file, use]) => (
              <tr key={format} className="border-b border-slate-700 align-top">
                <td className="py-3 pr-4 font-mono text-sky-400">{format}</td>
                <td className="py-3 pr-4 font-mono text-slate-300">{file}</td>
                <td className="py-3 text-slate-300">{use}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">compact</h2>
        <p className="text-slate-300 mb-4">
          One block per file, followed by project-wide sections. Sections without entries are left out (this sample
          has no external imports, so there is no <code className="text-sky-400">## EXTERNAL DEPS</code>). The
          dependency graph lists import specifiers as written in the source; reverse deps, cycles, orphans and unused
          exports are computed from resolved file paths.
        </p>
        <CodeBlock code={compactOutput} language="text" filename=".codemap/map.txt" />
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Symbol Legend</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2">
          {legend.map(([symbol, meaning]) => (
            <div key={symbol} className="flex items-baseline gap-3 text-sm">
              <code className="w-16 flex-shrink-0 text-sky-400 font-mono">{symbol}</code>
              <span className="text-slate-300">{meaning}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">markdown</h2>
        <p className="text-slate-300 mb-4">The same information with headings and lists (first files shown):</p>
        <CodeBlock code={markdownOutput} language="text" filename=".codemap/map.md" />
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">json</h2>
        <p className="text-slate-300 mb-4">
          The serialized <code className="text-sky-400">ScanResult</code> (see the{' '}
          <Link to="/docs/api" className="text-sky-400 hover:text-sky-300">API reference</Link> for the types). Trimmed to one file and shortened
          lists; <code className="text-sky-400">root</code> is the absolute scan root.
        </p>
        <CodeBlock code={jsonOutput} language="json" filename=".codemap/map.json" />
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">llms-txt</h2>
        <p className="text-slate-300 mb-4">
          A plain outline with a dependency list. It does not include the code-analysis sections (reverse deps,
          cycles, orphans, unused exports). Beginning shown:
        </p>
        <CodeBlock code={llmsOutput} language="text" filename=".codemap/map.txt" />
      </section>
    </div>
  )
}

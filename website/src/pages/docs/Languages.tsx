import { CodeBlock } from '../../components/CodeBlock'

const languages = [
  {
    name: 'TypeScript / JavaScript',
    id: 'typescript',
    extensions: '.ts .tsx .js .jsx .mjs .mts .cjs .cts',
    extracts: 'Functions, classes (generic, abstract, export default), interfaces, type aliases, enums, top-level constants, React components and hooks, decorators, imports, exports and re-exports.',
  },
  {
    name: 'Go',
    id: 'go',
    extensions: '.go',
    extracts: 'Functions, structs with their methods and embedded types, interfaces, type parameters (Go 1.18+), const blocks, package name.',
  },
  {
    name: 'Python',
    id: 'python',
    extensions: '.py',
    extracts: 'Functions, classes and methods (including async), decorators, dataclasses, imports.',
  },
  {
    name: 'Rust',
    id: 'rust',
    extensions: '.rs',
    extracts: 'Functions, structs with derives, traits, enums, impl methods, generics and lifetimes, use declarations.',
  },
  {
    name: 'PHP',
    id: 'php',
    extensions: '.php',
    extracts: 'Classes, interfaces, traits, methods, union and intersection types, constructor property promotion, namespace, use statements.',
  },
  {
    name: 'Java',
    id: 'java',
    extensions: '.java',
    extracts: 'Classes, interfaces and enums, sealed types with permits, generics and bounds, annotations, package, imports.',
  },
  {
    name: 'C#',
    id: 'csharp',
    extensions: '.cs',
    extracts: 'Classes, records, structs, interfaces, enums, primary constructors, init-only properties, namespace, using directives.',
  },
  {
    name: 'Kotlin',
    id: 'kotlin',
    extensions: '.kt .kts',
    extracts: 'Classes (data, sealed), objects and companion objects, suspend and extension functions, typealias, annotations, package.',
  },
  {
    name: 'Swift',
    id: 'swift',
    extensions: '.swift',
    extracts: 'Structs, classes, enums, protocols, extensions, func/init/deinit, let/var, attributes, imports.',
  },
  {
    name: 'Ruby',
    id: 'ruby',
    extensions: '.rb',
    extracts: 'Classes, modules, methods with visibility, attr_accessor/reader/writer, require/include/extend.',
  },
  {
    name: 'Dart',
    id: 'dart',
    extensions: '.dart',
    extracts: 'Classes (abstract, sealed, base), mixins, extensions, enums, typedefs, async functions, factory and named constructors, annotations.',
  },
]

const sampleOutput = `## EXTERNAL DEPS
  react: useState
  Foundation: Foundation
  java.util.List: List
  App\\Models\\User: User
  package:http/http.dart: http
  dataclasses: dataclass, field
  json: json
  std: fmt

## FILES

━━ Button.tsx (9L) [~95T]
  ⚛ Button({ label }: {label: string})
  🪝 useToggle(initial: boolean)

━━ Cart.cs (6L) [~57T]
  ◆ Item (1L)
  ◆ Cart ⊳ ICart (4L)
    .Total(items: IEnumerable<Item>) → decimal
  π Shop

━━ Main.kt (5L) [~52T]
  ƒ async load(id: String) → Order?
  ƒ String.slug() → String
  ◆ Order (1L)
  abstract ◆ Result (1L)
  π shop

━━ Model.swift (8L) [~57T]
  ◇ Shape
    .area() → Double
  ✦ Circle ← Shape
    .area() → Double

━━ Repo.java (7L) [~74T]
  ◆ Repo ⊳ Store (7L)
    .Repo(items: List<T>) → public
    .first() → T
  π com.shop

━━ Store.php (9L) [~55T]
  ◆ Store (7L)
    .__construct($limit: int)
    .find($id: int|string) → ?User
  π App

━━ cart.dart (9L) [~60T]
  ◆ Cart ⊳ Logger (5L)
    .Cart(items: dynamic)
    .async count() → Future<int>
  Δ Logger
    .log(msg: String)

━━ health.go (13L) [~58T]
  ƒ NewChecker(url: string) → *Checker
  ✦ Checker
    .Ping() → error
  π worker

━━ jobs.py (15L) [~109T]
  ƒ load(path: str) → list[Job]
  ∂dataclass ◆ Job (4L)
  ◆ Queue (6L)
    .__init__(name: str) → None
    .async push(job: Job) → bool

━━ lib.rs (11L) [~65T]
  ƒ origin() → Point<'static, i32>
  ✦ Point [Debug, Clone]
  Δ Shape
    .area(&self: Self) → f64;

━━ user.rb (10L) [~41T]
  ◆ User (11L)
    .initialize(name) → unknown
    .to_json(*args: Array) → unknown`

export function Languages() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-white mb-4">Supported Languages</h1>
      <p className="text-lg text-slate-300 mb-8">
        CodeMap 0.3.0 has parsers for 11 languages. The language is chosen by file extension; files with any other
        extension are not scanned. Parsers for languages that occur in the scanned tree are loaded automatically.
      </p>

      <section className="mb-12">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="py-3 pr-4 text-white font-semibold">Language</th>
                <th className="py-3 pr-4 text-white font-semibold">Id</th>
                <th className="py-3 pr-4 text-white font-semibold">Extensions</th>
                <th className="py-3 text-white font-semibold">Extracts</th>
              </tr>
            </thead>
            <tbody>
              {languages.map((lang) => (
                <tr key={lang.id} className="border-b border-slate-700 align-top">
                  <td className="py-3 pr-4 text-white whitespace-nowrap">{lang.name}</td>
                  <td className="py-3 pr-4 font-mono text-sky-400">{lang.id}</td>
                  <td className="py-3 pr-4 font-mono text-slate-300">{lang.extensions}</td>
                  <td className="py-3 text-slate-300">{lang.extracts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-slate-300 mt-4">
          The id is what the <code className="text-sky-400">languages</code> option accepts, e.g.{' '}
          <code className="text-sky-400">languages: ['typescript', 'go']</code> to scan only those two. JavaScript
          files use the TypeScript parser and are reported as <code className="text-sky-400">typescript</code>.
        </p>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">How the Parsers Work</h2>
        <p className="text-slate-300 mb-4">
          The parsers are hand-written, line- and brace-based scanners — there is no compiler or full syntax tree
          behind them, which keeps the package dependency-free but means unusual formatting can be misread.
          Comments and string literals are stripped before declarations are matched.
        </p>
        <div className="p-4 bg-slate-800 rounded-lg border border-slate-700 text-slate-300 text-sm">
          <strong className="text-white">Known limitation in 0.3.0:</strong> in the brace-based languages the parsers
          expect a declaration's opening brace on the same line. Classes written with the brace on the next line
          (Allman style, the usual layout for C# and PHP/PSR-12) are not detected or lose their methods.
        </div>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-bold text-white mb-4">Real Output</h2>
        <p className="text-slate-300 mb-4">
          One small file per language, mapped with <code className="text-sky-400">codemap</code> (the project-wide
          sections after the files are omitted):
        </p>
        <CodeBlock code={sampleOutput} language="text" filename=".codemap/map.txt" />
      </section>
    </div>
  )
}

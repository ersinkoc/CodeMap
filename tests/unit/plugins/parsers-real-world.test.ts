/**
 * Real-world inputs that 0.2.0 parsed incorrectly (regressions for 0.3.0).
 */
import { describe, it, expect } from 'vitest';
import * as P from '../../../src/plugins/index.js';
import { stripComments } from '../../../src/utils/comment-stripper.js';
import type {
  CodemapKernel,
  CodemapPlugin,
  FileAnalysis,
  LanguageParser,
} from '../../../src/types.js';

function parserOf(factory: () => CodemapPlugin): LanguageParser {
  let captured: LanguageParser | undefined;
  factory().install({
    registerParser(p: LanguageParser) {
      captured = p;
    },
    registerFormatter() {},
  } as unknown as CodemapKernel);
  return captured!;
}

const ts = parserOf(P.createTypescriptParserPlugin);
const fnNames = (r: FileAnalysis): string[] => r.functions.map((f) => f.name);
const classSummary = (r: FileAnalysis): string[] =>
  r.classes.map((c) => `${c.name}[${c.methods.map((m) => m.name).join(',')}]`);

describe('TypeScript parser — real-world syntax', () => {
  it('parses `import Default, { named }`, `import Default, * as ns` and side-effect imports', () => {
    const r = ts.parse(
      "import React, { useState } from 'react';\nimport def, * as ns from './x';\nimport './side.css';\nimport type Foo from './foo';\n",
      'a.ts'
    );
    expect(r.imports).toEqual([
      { from: 'react', names: ['React', 'useState'], kind: 'external', isTypeOnly: false },
      { from: './x', names: ['def', '* as ns'], kind: 'internal' },
      { from: './side.css', names: [], kind: 'internal' },
      { from: './foo', names: ['Foo'], kind: 'internal', isTypeOnly: true },
    ]);
  });

  it('parses multi-line `import Default, {` statements', () => {
    const r = ts.parse(
      "import React, {\n  useState,\n  useEffect,\n} from 'react';\nexport function f() {}\n",
      'a.ts'
    );
    expect(r.imports[0]!.names).toEqual(['React', 'useState', 'useEffect']);
    expect(fnNames(r)).toEqual(['f']);
  });

  it('records the exported (source) name for aliased and inline-type imports', () => {
    const r = ts.parse(
      "import { foo as bar, type Baz } from './x';\nexport { type Q, R as S } from './y';\n",
      'a.ts'
    );
    expect(r.imports[0]!.names).toEqual(['foo', 'Baz']);
    expect(r.exports[0]!.names).toEqual(['Q', 'S']);
  });

  it('does not report aliased / inline-type imports as unused exports', () => {
    const a = ts.parse(
      "import { foo as bar, type Baz } from './x';\nexport const use = [bar];\n",
      'a.ts'
    );
    const x = ts.parse(
      'export function foo() {}\nexport interface Baz {\n  v: string;\n}\n',
      'x.ts'
    );
    const analysis = P.analyzeCode({
      root: '/nonexistent',
      timestamp: '',
      files: [a, x],
      dependencyGraph: {},
      externalDeps: {},
      stats: {
        fileCount: 2,
        totalLoc: 0,
        totalTokens: 0,
        languageBreakdown: {},
        scanDurationMs: 0,
        incremental: false,
      },
    });
    expect(analysis.unusedExports.filter((u) => u.file === 'x.ts')).toEqual([]);
  });

  it('keeps lines aligned after an escaped newline inside a string', () => {
    const r = ts.parse(
      "const s = 'abc\\\ndef';\nimport { a } from './a';\nexport type T = string;\nexport function g() {}\n",
      'a.ts'
    );
    expect(fnNames(r)).toEqual(['g']);
    expect(r.types.map((t) => t.name)).toEqual(['T']);
  });

  it('does not list helpers declared inside function bodies as top-level functions', () => {
    const r = ts.parse(
      'export const App = () => {\n  const handle = () => {\n    return 1;\n  };\n  function inner() {}\n  const onClick = useCallback(() => {\n    function deeper() {}\n  }, []);\n  return null;\n};\nexport function real() {}\n',
      'App.tsx'
    );
    expect(fnNames(r)).toEqual(['real']);
    expect(r.components!.map((c) => c.name)).toEqual(['App']);
  });

  it('still reports declarations inside `namespace` and `declare module` blocks', () => {
    const r = ts.parse(
      "export namespace Utils {\n  export function helper() {}\n}\ndeclare module 'x' {\n  export interface Opts {\n    a: string;\n  }\n}\n",
      'a.ts'
    );
    expect(fnNames(r)).toEqual(['helper']);
    expect(r.interfaces.map((i) => i.name)).toEqual(['Opts']);
  });

  it('treats regex literals as opaque (no fake comments or strings)', () => {
    const r = ts.parse(
      'const re = /\\/*$/;\nconst q = /["\'`]/g;\nexport function lost() {}\nconst half = a / 2 / b;\nexport function kept() {}\n/* c */\n',
      'a.ts'
    );
    expect(fnNames(r)).toEqual(['lost', 'kept']);
  });

  it('does not treat JSX closing tags or division as regex literals', () => {
    const code = 'export function A() {\n  return <div>{a}/{b}</div>;\n}\nexport function B() {}\n';
    const r = ts.parse(code, 'a.tsx');
    expect(r.components!.map((c) => c.name)).toEqual(['A', 'B']);
  });

  it('parses generic classes, dotted and generic base classes', () => {
    const r = ts.parse(
      'export class Repo<T extends { id: string }> extends Base<T> implements IRepo<T>, Other {\n  get(id: string): T { return x; }\n}\nexport class C extends React.Component<P> {\n  render() { return null; }\n}\nexport default class Store {\n  get() {}\n}\nexport abstract class Shape<T = number> {\n  abstract area(): T;\n  protected override toString(): string { return ""; }\n}\n',
      'a.ts'
    );
    expect(classSummary(r)).toEqual(['Repo[get]', 'C[render]', 'Store[get]', 'Shape[toString]']);
    expect(r.classes[0]!.extends).toBe('Base<T>');
    expect(r.classes[0]!.implements).toEqual(['IRepo<T>', 'Other']);
    expect(r.classes[1]!.extends).toBe('React.Component<P>');
    expect(r.classes[3]!.abstract).toBe(true);
  });

  it('parses functions, interfaces and type aliases with nested generics', () => {
    const r = ts.parse(
      'export function map<T, U extends Record<string, Array<T>>>(xs: T[]): U {\n  return x;\n}\nexport interface Box<T extends Array<Map<string, T>>> {\n  v: T;\n}\nexport type Fn<T extends Promise<Array<T>>> = (x: T) => void;\n',
      'a.ts'
    );
    expect(fnNames(r)).toEqual(['map']);
    expect(r.interfaces.map((i) => i.name)).toEqual(['Box']);
    expect(r.interfaces[0]!.generics).toEqual(['T extends Array<Map<string, T>>']);
    expect(r.types.map((t) => t.name)).toEqual(['Fn']);
  });

  it('parses `export default function`, `declare function` and `declare const enum`', () => {
    const r = ts.parse(
      'export default function App() {\n  return 1;\n}\nexport declare function ext(a: string): void;\nexport declare const enum Dir {\n  Up,\n  Down,\n}\n',
      'a.ts'
    );
    expect(fnNames(r)).toEqual(['App', 'ext']);
    expect(r.enums.map((e) => [e.name, e.members])).toEqual([['Dir', ['Up', 'Down']]]);
  });

  it('tolerates unterminated declarations at end of file', () => {
    const r = ts.parse('export class Open<T extends { a: 1 }> {\n  m() {}\n', 'a.ts');
    expect(r.classes.map((c) => c.name)).toEqual(['Open']);
    const f = ts.parse('export function dangling(a: string', 'a.ts');
    expect(fnNames(f)).toEqual(['dangling']);
  });

  it('does not let overload signatures swallow the following declarations', () => {
    const r = ts.parse(
      'export function f(a: string): string;\nexport function f(a: number): number;\nexport function f(a: any) {\n  return a;\n}\nexport function g() {}\n',
      'a.ts'
    );
    expect(fnNames(r)).toEqual(['f', 'f', 'f', 'g']);
  });
});

describe('comment stripper — line structure and multi-line strings', () => {
  const cases: Array<[string, string]> = [
    ['typescript', "const a = 'x\\\ny';\nconst b = `t\\\nu`;\n"],
    ['python', 's = "a\\\nb"\nt = """x\\\ny"""\n'],
    ['kotlin', 'val q = """\n  {\n"""\n'],
    ['dart', "final q = '''\n  {\n''';\n"],
    ['csharp', 'var q = """\n  {\n  """;\n'],
    ['java', 'String q = """\n  {\n  """;\n'],
    ['swift', 'let q = """\n  {\n  """\n'],
    ['ruby', "s = 'a\\\nb'\n"],
  ];

  it.each(cases)('%s: output has exactly as many lines as the input', (lang, code) => {
    const out = stripComments(code, lang);
    expect(out.split('\n')).toHaveLength(code.split('\n').length);
    expect(out).toHaveLength(code.length);
  });

  it.each(['kotlin', 'swift', 'java', 'csharp', 'dart'])(
    '%s: blanks braces inside """ strings',
    (lang) => {
      const out = stripComments('x = """\n } class Fake {\n"""\nnext\n', lang);
      expect(out).not.toContain('{');
      expect(out).not.toContain('Fake');
      expect(out).toContain('next');
    }
  );

  it('leaves an unterminated regex-like slash at end of input alone', () => {
    expect(stripComments('x = /abc', 'typescript')).toBe('x = /abc');
  });

  it('blanks escapes inside """ strings without losing lines', () => {
    const code = 'val q = """a\\"""b\\\nc"""\nfun after() {}\n';
    const out = stripComments(code, 'kotlin');
    expect(out.split('\n')).toHaveLength(code.split('\n').length);
    expect(out).toContain('fun after() {}');
    expect(out).not.toContain('b');
  });

  it('handles C# raw strings with more than three quotes', () => {
    const out = stripComments('var q = """"\n { """ }\n"""";\nclass After {}\n', 'csharp');
    expect(out).toContain('class After {}');
    expect(out.split('\n')[1]).not.toContain('{');
  });
});

describe('other parsers — generics and multi-line strings', () => {
  const sum = (r: FileAnalysis) => ({ f: fnNames(r), c: classSummary(r) });

  it('Java: nested-generic class headers and text blocks', () => {
    const java = parserOf(P.createJavaParserPlugin);
    expect(
      sum(
        java.parse(
          'public class Repo<T extends Comparable<T>> extends Base<T> implements I<T> {\n  public void after() {}\n}\nclass Second {}\n',
          'A.java'
        )
      )
    ).toEqual({ f: [], c: ['Repo[after]', 'Second[]'] });
    expect(
      sum(
        java.parse(
          'public class Repo {\n  String q = """\n    } class Fake {\n    """;\n  public void after() {}\n}\nclass Second {}\n',
          'A.java'
        )
      )
    ).toEqual({ f: [], c: ['Repo[after]', 'Second[]'] });
  });

  it('Kotlin: raw strings do not break class bodies', () => {
    const kt = parserOf(P.createKotlinParserPlugin);
    expect(
      sum(
        kt.parse(
          'class Repo {\n  val q = """\n    } class Fake {\n  """\n  fun after() {}\n}\nfun top() {}\n',
          'A.kt'
        )
      )
    ).toEqual({
      f: ['top'],
      c: ['Repo[after]'],
    });
  });

  it('Swift: multi-line strings do not break class bodies', () => {
    const swift = parserOf(P.createSwiftParserPlugin);
    expect(
      sum(
        swift.parse(
          'class Repo {\n  let q = """\n    } class Fake {\n  """\n  func after() {}\n}\nfunc top() {}\n',
          'A.swift'
        )
      )
    ).toEqual({
      f: ['top'],
      c: ['Repo[after]'],
    });
  });

  it("Dart: generic class headers and ''' strings", () => {
    const dart = parserOf(P.createDartParserPlugin);
    expect(
      sum(
        dart.parse(
          'class Repo<T extends Comparable<T>> extends Base<T> {\n  void after() {}\n}\nvoid top() {}\n',
          'a.dart'
        )
      )
    ).toEqual({
      f: ['top'],
      c: ['Repo[after]'],
    });
    expect(
      sum(
        dart.parse(
          "class Repo {\n  final q = '''\n    } class Fake {\n  ''';\n  void after() {}\n}\nvoid top() {}\n",
          'a.dart'
        )
      )
    ).toEqual({
      f: ['top'],
      c: ['Repo[after]'],
    });
  });

  it('C#: raw string literals do not break class bodies', () => {
    const cs = parserOf(P.createCsharpParserPlugin);
    expect(
      sum(
        cs.parse(
          'public class Repo {\n  string q = """\n    } class Fake {\n    """;\n  public void After() {}\n}\npublic class Second {}\n',
          'A.cs'
        )
      )
    ).toEqual({
      f: [],
      c: ['Repo[After]', 'Second[]'],
    });
  });

  it('Rust / Kotlin / Swift: nested generics in declarations', () => {
    const rust = parserOf(P.createRustParserPlugin);
    expect(
      fnNames(
        rust.parse('pub fn wrap<T: Into<Vec<u8>>>(x: T) -> Vec<u8> {\n  x.into()\n}\n', 'a.rs')
      )
    ).toEqual(['wrap']);
    const kt = parserOf(P.createKotlinParserPlugin);
    expect(
      classSummary(
        kt.parse(
          'class Cache<K : Comparable<K>, V : List<Map<K, V>>> {\n  fun get() {}\n}\n',
          'a.kt'
        )
      )
    ).toEqual(['Cache[get]']);
    const swift = parserOf(P.createSwiftParserPlugin);
    expect(
      classSummary(
        swift.parse('class Box<T: Sequence<Array<Int>>>: Base {\n  func get() {}\n}\n', 'a.swift')
      )
    ).toEqual(['Box[get]']);
  });
});

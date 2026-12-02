/**
 * Regression tests (0.3.1): declaration headers whose opening brace is on the
 * next line (Allman style) must parse exactly like same-line braces.
 */
import { describe, it, expect } from 'vitest';
import type {
  CodemapPlugin,
  CodemapKernel,
  FileAnalysis,
  LanguageParser,
} from '../../../src/types.js';
import { joinAllmanBraces } from '../../../src/utils/brace-counter.js';
import { createTypescriptParserPlugin } from '../../../src/plugins/core/typescript-parser.js';
import { createCsharpParserPlugin } from '../../../src/plugins/optional/csharp-parser.js';
import { createPhpParserPlugin } from '../../../src/plugins/optional/php-parser.js';
import { createJavaParserPlugin } from '../../../src/plugins/optional/java-parser.js';
import { createRustParserPlugin } from '../../../src/plugins/optional/rust-parser.js';
import { createKotlinParserPlugin } from '../../../src/plugins/optional/kotlin-parser.js';
import { createSwiftParserPlugin } from '../../../src/plugins/optional/swift-parser.js';
import { createDartParserPlugin } from '../../../src/plugins/optional/dart-parser.js';

function parserOf(factory: () => CodemapPlugin): LanguageParser {
  let captured: LanguageParser | undefined;
  factory().install({
    registerParser: (p: LanguageParser) => (captured = p),
  } as unknown as CodemapKernel);
  return captured!;
}

/** Same source in K&R and Allman style must produce the same structure (minus loc). */
function expectSameStructure(
  parser: LanguageParser,
  knr: string,
  allman: string,
  file: string
): FileAnalysis {
  const a = parser.parse(knr, file);
  const b = parser.parse(allman, file);
  const shape = (r: FileAnalysis) => ({
    functions: r.functions.map((f) => f.name),
    classes: r.classes.map((c) => [c.name, c.methods.map((m) => m.name)]),
    interfaces: r.interfaces.map((i) => i.name),
    structs: (r.structs ?? []).map((s) => [s.name, s.methods.map((m) => m.name)]),
    traits: (r.traits ?? []).map((t) => [t.name, t.methods.map((m) => m.name)]),
  });
  expect(shape(b)).toEqual(shape(a));
  return b;
}

describe('joinAllmanBraces', () => {
  it('moves a brace on its own line onto the header and keeps the line count', () => {
    expect(joinAllmanBraces(['class A', '{', '}'])).toEqual(['class A {', '', '}']);
    expect(joinAllmanBraces(['f()', '', '  { return 1; }'])).toEqual(['f() { return 1; }', '', '']);
  });

  it('leaves bare blocks, initializers and list elements alone', () => {
    const lines = ['int x;', '{', '}', '{', 'a,', '{', '{'];
    expect(joinAllmanBraces(lines)).toEqual(lines);
  });

  it('ignores a leading brace with no header', () => {
    expect(joinAllmanBraces(['', '{', '}'])).toEqual(['', '{', '}']);
  });
});

describe('Allman-style braces', () => {
  it('Java: class and methods', () => {
    const r = parserOf(createJavaParserPlugin).parse(
      'public class A\n{\n  public int f()\n  {\n    return 1;\n  }\n}',
      'A.java'
    );
    expect(r.classes).toHaveLength(1);
    expect(r.classes[0]!.name).toBe('A');
    expect(r.classes[0]!.loc).toBe(7);
    expect(r.classes[0]!.methods.map((m) => [m.name, m.returnType])).toEqual([['f', 'int']]);
    expect(r.functions).toHaveLength(0);
  });

  it('Java: interface and enum', () => {
    const r = parserOf(createJavaParserPlugin).parse(
      'public interface I\n{\n  int f();\n}\npublic enum E\n{\n  A,\n  B\n}',
      'I.java'
    );
    expect(r.interfaces.map((i) => [i.name, (i.methods ?? []).map((m) => m.name)])).toEqual([
      ['I', ['f']],
    ]);
    expect(r.enums.map((e) => [e.name, e.members])).toEqual([['E', ['A', 'B']]]);
  });

  it('C#: namespace, class and method', () => {
    const r = parserOf(createCsharpParserPlugin).parse(
      'namespace App\n{\n  public class A\n  {\n    public int F()\n    {\n      return 1;\n    }\n  }\n}',
      'A.cs'
    );
    expect(r.classes.map((c) => [c.name, c.methods.map((m) => m.name)])).toEqual([['A', ['F']]]);
  });

  it('C#: K&R and Allman give the same structure', () => {
    expectSameStructure(
      parserOf(createCsharpParserPlugin),
      'public interface IRepo {\n  int Count();\n}\npublic class Repo : IRepo {\n  public int Count() {\n    return 0;\n  }\n}',
      'public interface IRepo\n{\n  int Count();\n}\npublic class Repo : IRepo\n{\n  public int Count()\n  {\n    return 0;\n  }\n}',
      'Repo.cs'
    );
  });

  it('PHP: class and method', () => {
    const r = parserOf(createPhpParserPlugin).parse(
      '<?php\nclass A\n{\n  public function f(): int\n  {\n    return 1;\n  }\n}',
      'A.php'
    );
    expect(r.classes.map((c) => [c.name, c.methods.map((m) => [m.name, m.returnType])])).toEqual([
      ['A', [['f', 'int']]],
    ]);
    expect(r.functions).toHaveLength(0);
  });

  it('TypeScript: class, interface and function', () => {
    const b = expectSameStructure(
      parserOf(createTypescriptParserPlugin),
      'export class A {\n  f(): number {\n    return 1;\n  }\n}\nexport interface I {\n  x: number;\n}\nexport function g(): void {\n}',
      'export class A\n{\n  f(): number\n  {\n    return 1;\n  }\n}\nexport interface I\n{\n  x: number;\n}\nexport function g(): void\n{\n}',
      'a.ts'
    );
    expect(b.classes[0]!.methods.map((m) => m.name)).toEqual(['f']);
    expect(b.interfaces[0]!.properties.map((p) => p.name)).toEqual(['x']);
  });

  it('Rust: impl methods stay on the struct and are not top-level functions', () => {
    const r = parserOf(createRustParserPlugin).parse(
      'pub struct A\n{\n    x: i32,\n}\n\nimpl A\n{\n    pub fn f(&self) -> i32\n    {\n        1\n    }\n}\n\npub trait T\n{\n    fn g(&self) -> i32;\n}',
      'a.rs'
    );
    expect(r.functions).toHaveLength(0);
    expect(
      r.structs!.map((s) => [s.name, s.fields.map((f) => f.name), s.methods.map((m) => m.name)])
    ).toEqual([['A', ['x'], ['f']]]);
    expect(r.traits!.map((t) => [t.name, t.methods.map((m) => m.name)])).toEqual([['T', ['g']]]);
  });

  it('Kotlin: methods stay in the class and are not top-level functions', () => {
    const r = parserOf(createKotlinParserPlugin).parse(
      'class A\n{\n    fun f(): Int\n    {\n        return 1\n    }\n}',
      'A.kt'
    );
    expect(r.functions).toHaveLength(0);
    expect(r.classes.map((c) => [c.name, c.loc, c.methods.map((m) => m.name)])).toEqual([
      ['A', 7, ['f']],
    ]);
  });

  it('Swift: methods stay in the class', () => {
    const r = parserOf(createSwiftParserPlugin).parse(
      'class A\n{\n    func f() -> Int\n    {\n        return 1\n    }\n}',
      'A.swift'
    );
    expect(r.functions).toHaveLength(0);
    expect(r.classes.map((c) => [c.name, c.methods.map((m) => m.name)])).toEqual([['A', ['f']]]);
  });

  it('Dart: methods stay in the class', () => {
    const r = parserOf(createDartParserPlugin).parse(
      'class A\n{\n  int f()\n  {\n    return 1;\n  }\n}',
      'a.dart'
    );
    expect(r.functions).toHaveLength(0);
    expect(r.classes.map((c) => [c.name, c.methods.map((m) => m.name)])).toEqual([['A', ['f']]]);
  });
});

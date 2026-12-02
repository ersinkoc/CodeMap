/**
 * Regression tests (0.3.5): parameter lists.
 * - TypeScript, Kotlin, Swift: a function-typed parameter (`cb: (e: Event) => void`)
 *   cut the list at its first `)`, so its type was truncated and every later
 *   parameter was lost; TS constructor parameter properties (`private readonly x`)
 *   were dropped.
 * - C#: `int[] xs` and generic types containing `, ` (`Dictionary<string, int>`)
 *   were dropped, and so was every parameter with a string default value.
 * - Java: wildcard types (`List<? extends T>`) and annotations with arguments.
 * - Dart: a named parameter with a string default value was dropped.
 */
import { describe, it, expect } from 'vitest';
import type { CodemapPlugin, CodemapKernel, LanguageParser } from '../../src/types.js';
import { stripComments } from '../../src/utils/comment-stripper.js';
import { createTypescriptParserPlugin } from '../../src/plugins/core/typescript-parser.js';
import { createCsharpParserPlugin } from '../../src/plugins/optional/csharp-parser.js';
import { createJavaParserPlugin } from '../../src/plugins/optional/java-parser.js';
import { createKotlinParserPlugin } from '../../src/plugins/optional/kotlin-parser.js';
import { createSwiftParserPlugin } from '../../src/plugins/optional/swift-parser.js';
import { createDartParserPlugin } from '../../src/plugins/optional/dart-parser.js';

function parserOf(factory: () => CodemapPlugin): LanguageParser {
  let captured: LanguageParser | undefined;
  factory().install({
    registerParser: (p: LanguageParser) => (captured = p),
  } as unknown as CodemapKernel);
  return captured!;
}

/** `name:type` (plus `?` when optional) of the first method of the first class. */
function methodParams(
  factory: () => CodemapPlugin,
  file: string,
  language: string,
  src: string
): string[] {
  // The kernel strips comments and blanks string literals before parsing
  const r = parserOf(factory).parse(stripComments(src, language), file);
  return r.classes[0]!.methods[0]!.params.map((p) => `${p.name}:${p.type}${p.optional ? '?' : ''}`);
}

describe('0.3.5: function-typed parameters keep the rest of the list', () => {
  it('TypeScript functions, arrow functions, methods, constructors and interfaces', () => {
    const r = parserOf(createTypescriptParserPlugin).parse(
      [
        'export function f(cb: (a: number) => void, x: string): void {}',
        'export class A {',
        '  m(cb: () => void, y = "a, b"): void {}',
        '  constructor(private readonly fn: (x: number) => string, public z: string) {}',
        '}',
        'export interface I {',
        '  h(cb: (v: string) => void, k: number): void;',
        '}',
      ].join('\n'),
      'a.ts'
    );
    const show = (ps: readonly { name: string; type: string; optional?: boolean | undefined }[]) =>
      ps.map((p) => `${p.name}:${p.type}${p.optional ? '?' : ''}`);
    expect(show(r.functions[0]!.params)).toEqual(['cb:(a: number) => void', 'x:string']);
    const [m, ctor] = r.classes[0]!.methods;
    expect(show(m!.params)).toEqual(['cb:() => void', 'y:unknown?']);
    expect(show(ctor!.params)).toEqual(['fn:(x: number) => string', 'z:string']);
    expect(show(r.interfaces[0]!.methods![0]!.params)).toEqual([
      'cb:(v: string) => void',
      'k:number',
    ]);
  });

  it('TypeScript generic constraints with function types before the list', () => {
    const r = parserOf(createTypescriptParserPlugin).parse(
      'export function g<T extends (x: number) => void>(fn: T, n: number): T {\n  return fn;\n}\n',
      'a.ts'
    );
    expect(r.functions[0]!.params.map((p) => `${p.name}:${p.type}`)).toEqual(['fn:T', 'n:number']);
  });

  it('Kotlin and Swift', () => {
    expect(
      methodParams(
        createKotlinParserPlugin,
        'a.kt',
        'kotlin',
        'class A {\n  fun m(f: (Int, String) -> Unit, s: String = "a, b", n: Int) {}\n}'
      )
    ).toEqual(['f:(Int, String) -> Unit', 's:String', 'n:Int']);
    expect(
      methodParams(
        createSwiftParserPlugin,
        'a.swift',
        'swift',
        'class A {\n  func m(f: (Int, String) -> Void, s: String = "a, b", n: Int) {}\n}'
      )
    ).toEqual(['f:(Int, String) -> Void', 's:String', 'n:Int']);
  });
});

describe('0.3.5: C# parameters', () => {
  it('keeps arrays, generic types with spaces, tuples, modifiers and string defaults', () => {
    expect(
      methodParams(
        createCsharpParserPlugin,
        'a.cs',
        'csharp',
        [
          'public class A {',
          '  public void M([FromBody] Dictionary<string, int> map, int[] xs, Func<int, string> f, (int x, string y) pair,',
          '      ref int r, params object[] rest, string s = "a, b", int n = 5) {}',
          '}',
        ].join('\n')
      )
    ).toEqual([
      'map:Dictionary<string, int>',
      'xs:int[]',
      'f:Func<int, string>',
      'pair:(int x, string y)',
      'r:int',
      'rest:object[]',
      's:string?',
      'n:int?',
    ]);
  });
});

describe('0.3.5: Java and Dart parameters', () => {
  it('Java wildcard types and annotations with arguments', () => {
    expect(
      methodParams(
        createJavaParserPlugin,
        'A.java',
        'java',
        'public class A {\n  public void m(final List<? extends T> l, @Size(max = 5) String s, Object... rest) {}\n}'
      )
    ).toEqual(['l:List<? extends T>', 's:String', '...rest:Object[]']);
  });

  it('Dart named parameters with string defaults', () => {
    expect(
      methodParams(
        createDartParserPlugin,
        'a.dart',
        'dart',
        'class A {\n  void m(Map<String, int> m, {String s = "a, b", required int n, int k = 1}) {}\n}'
      )
    ).toEqual(['m:Map<String, int>', 's:String?', 'n:int', 'k:int?']);
  });
});

describe('0.3.5: TypeScript function bodies and signatures', () => {
  const ts = () => parserOf(createTypescriptParserPlugin);

  it('`{}` in a parameter default does not end the body (loc) or turn body statements into methods', () => {
    const r = ts().parse(
      [
        'export function a(o = {}) {', //   1
        '  const x = 1;',
        '  return x;',
        '}', //                              4
        'export function b(',
        '  o: Opts = {},',
        '): number {',
        '  return 2;',
        '}', //                              9
        'export class K {',
        '  m(o = {}): void {',
        '    one();',
        '    two();',
        '  }',
        '  n(): void {}',
        '}',
      ].join('\n'),
      'a.ts'
    );
    expect(r.functions.map((f) => [f.name, f.loc, f.returnType])).toEqual([
      ['a', 4, 'void'],
      ['b', 5, 'number'],
    ]);
    expect(r.classes[0]!.methods.map((m) => [m.name, m.loc])).toEqual([
      ['m', 4],
      ['n', 1],
    ]);
  });

  it('calls inside an arrow-function property are not methods', () => {
    const r = ts().parse(
      [
        'export class Loop {',
        '  private tick = (): void => {',
        '    for (const listener of this.listeners) {',
        '      listener(1)',
        '    }',
        '  }',
        '  start(): void {',
        '    this.tick()',
        '  }',
        '}',
      ].join('\n'),
      'a.ts'
    );
    expect(r.classes[0]!.methods.map((m) => m.name)).toEqual(['start']);
  });

  it('multi-line signatures with function-typed type parameters keep params and return type', () => {
    const r = ts().parse(
      [
        'export function debounce<T extends (...args: unknown[]) => unknown>(',
        '  fn: T,',
        '  wait: number,',
        '  options: DebounceOptions = {}',
        '): DebouncedFunction<T> {',
        '  return fn as never;',
        '}',
      ].join('\n'),
      'a.ts'
    );
    const f = r.functions[0]!;
    expect([f.name, f.params.map((p) => p.name), f.returnType, f.loc]).toEqual([
      'debounce',
      ['fn', 'wait', 'options'],
      'DebouncedFunction<T>',
      7,
    ]);
  });
});

describe('0.3.5: Dart records, annotations and stray tokens', () => {
  it('keeps record types, strips annotations and skips tokens that are not parameters', () => {
    expect(
      methodParams(
        createDartParserPlugin,
        'a.dart',
        'dart',
        "class A {\n  void m((int, String) pair, @Deprecated('x') int a, ?) {}\n}"
      )
    ).toEqual(['pair:(int, String)', 'a:int']);
  });
});

/**
 * Edge-case inputs for the line-oriented parsers: empty / malformed parameter
 * segments, generic brackets inside parameter lists, blank lines inside type
 * bodies and similar shapes that the feature-oriented suites do not produce.
 * Each case asserts the parser's observable output, not just that it runs.
 */
import { describe, it, expect } from 'vitest';
import type { LanguageParser, CodemapKernel, CodemapPlugin, FunctionInfo } from '../../../src/types.js';
import { createTypescriptParserPlugin } from '../../../src/plugins/core/typescript-parser.js';
import { createPythonParserPlugin } from '../../../src/plugins/optional/python-parser.js';
import { createGoParserPlugin } from '../../../src/plugins/optional/go-parser.js';
import { createJavaParserPlugin } from '../../../src/plugins/optional/java-parser.js';
import { createCsharpParserPlugin } from '../../../src/plugins/optional/csharp-parser.js';
import { createDartParserPlugin } from '../../../src/plugins/optional/dart-parser.js';
import { createKotlinParserPlugin } from '../../../src/plugins/optional/kotlin-parser.js';
import { createPhpParserPlugin } from '../../../src/plugins/optional/php-parser.js';
import { createRubyParserPlugin } from '../../../src/plugins/optional/ruby-parser.js';
import { createRustParserPlugin } from '../../../src/plugins/optional/rust-parser.js';
import { createSwiftParserPlugin } from '../../../src/plugins/optional/swift-parser.js';

function getParser(create: () => CodemapPlugin): LanguageParser {
  let captured: LanguageParser | undefined;
  const kernel = {
    registerParser(parser: LanguageParser) {
      captured = parser;
    },
  } as unknown as CodemapKernel;
  create().install(kernel);
  if (!captured) throw new Error('Parser was not registered');
  return captured;
}

const paramNames = (fn: FunctionInfo | undefined): string[] =>
  (fn?.params ?? []).map((p) => p.name);

describe('TypeScript parser edge cases', () => {
  const parser = getParser(createTypescriptParserPlugin);

  it('skips empty, decorator-only and unparsable parameter segments', () => {
    const result = parser.parse('export function f(a: string, , @Inject, not valid) {}\n', 'a.ts');
    expect(paramNames(result.functions[0])).toEqual(['a']);
  });

  it('keeps a parenthesised const initialiser without => as a constant', () => {
    const result = parser.parse('export const total = (1 + 2);\n', 'a.ts');
    expect(result.functions).toEqual([]);
    expect(result.constants.map((c) => c.name)).toEqual(['total']);
  });
});

describe('Python parser edge cases', () => {
  const parser = getParser(createPythonParserPlugin);

  it('handles tab indentation, blank lines and shallow lines in class bodies', () => {
    const code = [
      'class A:',
      '\tdef first(self, a, , b,):',
      '\t\tpass',
      '',
      '\tdef second(self):',
      '\t\tpass',
      '',
      'class B:',
      '  x = 1',
      '  def shallow(self):',
      '    pass',
      '',
      'def after():',
      '    pass',
    ].join('\n');
    const result = parser.parse(code, 'a.py');
    const a = result.classes.find((c) => c.name === 'A')!;
    expect(a.methods.map((m) => m.name)).toEqual(['first', 'second']);
    expect(paramNames(a.methods[0])).toEqual(['a', 'b']);
    expect(result.classes.find((c) => c.name === 'B')!.methods).toEqual([]);
    expect(result.functions.map((f) => f.name)).toContain('after');
  });
});

describe('Go parser edge cases', () => {
  const parser = getParser(createGoParserPlugin);

  it('handles blank lines in struct and interface bodies and empty segments', () => {
    const code = [
      'package main',
      '',
      'type S struct {',
      '\tA int',
      '',
      '\tB string',
      '}',
      '',
      'type I interface {',
      '\tClose()',
      '',
      '\tRead(p []byte) (int, error)',
      '}',
      '',
      'func F(a int, , b string) {',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.go');
    const s = result.structs?.find((c) => c.name === 'S');
    expect(s?.fields.map((p) => p.name)).toEqual(['A', 'B']);
    const i = result.interfaces.find((x) => x.name === 'I');
    const close = i?.methods?.find((m) => m.name === 'Close');
    expect(close?.returnType).toBe('void');
    expect(paramNames(result.functions.find((f) => f.name === 'F'))).toEqual(['a', 'b']);
  });
});

describe('Java parser edge cases', () => {
  const parser = getParser(createJavaParserPlugin);

  it('skips annotation-only parameters', () => {
    const code = [
      'public class A {',
      '  public void m(@NonNull String a, @Deprecated) {',
      '  }',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'A.java');
    const m = result.classes[0]?.methods.find((x) => x.name === 'm');
    expect(paramNames(m)).toEqual(['a']);
  });
});

describe('Java enum without a body', () => {
  const parser = getParser(createJavaParserPlugin);

  it('reports no members when the enum has no braces', () => {
    const result = parser.parse('public enum Empty\n', 'Empty.java');
    expect(result.enums.find((e) => e.name === 'Empty')?.members).toEqual([]);
  });
});

describe('C# parser edge cases', () => {
  const parser = getParser(createCsharpParserPlugin);

  it('tracks generic brackets in parameters and skips attribute-only parameters', () => {
    const code = [
      'public class A',
      '{',
      '    public void M(List<int> items, [FromBody], int y)',
      '    {',
      '    }',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'A.cs');
    const m = result.classes[0]?.methods.find((x) => x.name === 'M');
    expect(paramNames(m)).toEqual(['items', 'y']);
  });
});

describe('Dart parser edge cases', () => {
  const parser = getParser(createDartParserPlugin);

  it('skips empty parameter segments', () => {
    const code = [
      'void f(int a, , {}, {}, this., int b) {',
      '}',
      'void g({}) {',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.dart');
    expect(paramNames(result.functions.find((f) => f.name === 'f'))).toEqual(['a', 'b']);
    expect(paramNames(result.functions.find((f) => f.name === 'g'))).toEqual([]);
  });

  it('stops enum members at a bare semicolon and at a member with a body', () => {
    const code = [
      'enum Color {',
      '  red,',
      '  green',
      '  ;',
      '  final int x = 0;',
      '}',
      '',
      'enum Mode {',
      '  a,',
      '  b({}),',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.dart');
    expect(result.enums.find((e) => e.name === 'Color')?.members).toEqual(['red', 'green']);
    expect(result.enums.find((e) => e.name === 'Mode')?.members).toEqual(['a']);
  });
});

describe('Kotlin parser edge cases', () => {
  const parser = getParser(createKotlinParserPlugin);

  it('handles generic parameters, blank interface lines and default methods', () => {
    const code = [
      'interface Repo {',
      '  val name: String',
      '',
      '  fun all(xs: List<Int>, m: Map<String, Int>): List<Int>',
      '',
      '  fun describe(): String {',
      '    return name',
      '  }',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.kt');
    const repo = result.interfaces.find((i) => i.name === 'Repo');
    expect(repo?.methods?.map((m) => m.name)).toEqual(['all', 'describe']);
    expect(paramNames(repo?.methods?.[0])).toEqual(['xs', 'm']);
    expect(repo?.properties?.map((p) => p.name)).toEqual(['name']);
  });

  it('falls back to Unit for a bare return-type colon', () => {
    const result = parser.parse('fun weird(): = 1\n', 'a.kt');
    expect(result.functions.find((f) => f.name === 'weird')?.returnType).toBe('Unit');
  });
});

describe('PHP parser edge cases', () => {
  const parser = getParser(createPhpParserPlugin);

  it('tracks array defaults in parameters and promoted properties', () => {
    const code = [
      '<?php',
      'class A {',
      '    public function __construct(private array $items = [], , public int $n = 0) {',
      '    }',
      '    public function m(array $opts = [], , int $x = 1) {',
      '    }',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.php');
    const a = result.classes.find((c) => c.name === 'A');
    expect(paramNames(a?.methods.find((m) => m.name === 'm'))).toEqual(['$opts', '$x']);
  });

  it('finds no promoted properties in an empty constructor', () => {
    const code = ['<?php', 'class B {', '    public function __construct() {', '    }', '}'].join('\n');
    const result = parser.parse(code, 'b.php');
    expect(result.classes.find((c) => c.name === 'B')?.properties).toEqual([]);
  });
});

describe('Ruby parser edge cases', () => {
  const parser = getParser(createRubyParserPlugin);

  it('tracks bracket defaults and skips empty parameter segments', () => {
    const code = ['def f(a = [], , b = {})', '  a', 'end'].join('\n');
    const result = parser.parse(code, 'a.rb');
    expect(paramNames(result.functions.find((f) => f.name === 'f'))).toEqual(['a', 'b']);
  });
});

describe('Rust parser edge cases', () => {
  const parser = getParser(createRustParserPlugin);

  it('handles nested generics, blank enum lines and empty parameter segments', () => {
    const code = [
      'pub fn f<T: Into<Vec<u8>>, U>(a: T, , b: U) {',
      '}',
      '',
      'pub struct S<F: Fn(u8), T: Into<String> {',
      '    f: F,',
      '}',
      '',
      'pub enum E {',
      '    A,',
      '',
      '    B,',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.rs');
    const f = result.functions.find((x) => x.name === 'f');
    expect(paramNames(f)).toEqual(['a', 'b']);
    expect(result.enums.find((e) => e.name === 'E')?.members).toEqual(['A', 'B']);
    expect(result.structs?.find((x) => x.name === 'S')?.generics).toEqual(['F', 'T']);
  });
});

describe('Swift parser edge cases', () => {
  const parser = getParser(createSwiftParserPlugin);

  it('handles collection-typed parameters and blank protocol lines', () => {
    const code = [
      'func f(a: [Int], b: Dictionary<String, Int>) {',
      '}',
      '',
      'protocol P {',
      '    var name: String { get }',
      '',
      '    func run()',
      '',
      '}',
    ].join('\n');
    const result = parser.parse(code, 'a.swift');
    expect(paramNames(result.functions.find((x) => x.name === 'f'))).toEqual(['a', 'b']);
    const p = result.interfaces.find((i) => i.name === 'P');
    expect(p?.methods?.map((m) => m.name)).toEqual(['run']);
    expect(p?.properties?.map((x) => x.name)).toEqual(['name']);
  });
});

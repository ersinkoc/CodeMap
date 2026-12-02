/**
 * Regression tests (0.3.2):
 * - a declaration header spanning several lines followed by a lone `{`
 *   (Allman style) parses like the same header on one line;
 * - Java enum constants sharing a line are all extracted.
 */
import { describe, it, expect } from 'vitest';
import type {
  CodemapPlugin,
  CodemapKernel,
  FileAnalysis,
  LanguageParser,
} from '../../src/types.js';
import { joinAllmanBraces } from '../../src/utils/brace-counter.js';
import { createTypescriptParserPlugin } from '../../src/plugins/core/typescript-parser.js';
import { createCsharpParserPlugin } from '../../src/plugins/optional/csharp-parser.js';
import { createPhpParserPlugin } from '../../src/plugins/optional/php-parser.js';
import { createJavaParserPlugin } from '../../src/plugins/optional/java-parser.js';
import { createRustParserPlugin } from '../../src/plugins/optional/rust-parser.js';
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

/** Everything the map shows about classes/interfaces/functions, including loc. */
function shape(r: FileAnalysis) {
  const fn = (f: FileAnalysis['functions'][number]) => ({
    name: f.name,
    params: f.params.map((p) => `${p.name}:${p.type ?? ''}`),
    returnType: f.returnType,
    loc: f.loc,
  });
  return {
    functions: r.functions.map(fn),
    classes: r.classes.map((c) => ({
      name: c.name,
      extends: c.extends,
      implements: c.implements,
      loc: c.loc,
      methods: c.methods.map(fn),
    })),
    interfaces: r.interfaces.map((i) => ({
      name: i.name,
      extends: i.extends,
      methods: (i.methods ?? []).map(fn),
    })),
    structs: (r.structs ?? []).map((s) => ({ name: s.name, methods: s.methods.map(fn) })),
  };
}

/**
 * The multi-line Allman source must give the same structure as the same
 * source with each header on one line (blank lines keep line numbers equal).
 */
function expectSameAsOneLine(
  factory: () => CodemapPlugin,
  file: string,
  multi: string,
  oneLine: string
): FileAnalysis {
  expect(multi.split('\n')).toHaveLength(oneLine.split('\n').length);
  const parser = parserOf(factory);
  const a = parser.parse(oneLine, file);
  const b = parser.parse(multi, file);
  expect(shape(b)).toEqual(shape(a));
  return b;
}

describe('0.3.2: joinAllmanBraces joins multi-line headers', () => {
  it('joins every header line into the first one and keeps the line count', () => {
    expect(
      joinAllmanBraces(['public class A', '    extends B', '    implements C', '{', '}'])
    ).toEqual(['public class A extends B implements C {', '', '', '', '}']);
    expect(joinAllmanBraces(['  void f(', '      int a,', '      int b)', '  {', '  }'])).toEqual([
      '  void f(int a, int b) {',
      '',
      '',
      '',
      '  }',
    ]);
    expect(joinAllmanBraces(['class A :', '    IFoo,', '    IBar', '{'])).toEqual([
      'class A : IFoo, IBar {',
      '',
      '',
      '',
    ]);
  });

  it('does not pull in the previous statement or annotations', () => {
    expect(joinAllmanBraces(['val x = 1', 'fun f()', '{'])).toEqual(['val x = 1', 'fun f() {', '']);
    expect(joinAllmanBraces(['@Override', 'public void f()', '{'])).toEqual([
      '@Override',
      'public void f() {',
      '',
    ]);
    expect(joinAllmanBraces(['[HttpGet]', 'public int F(', '    int a)', '{'])).toEqual([
      '[HttpGet]',
      'public int F(int a) {',
      '',
      '',
    ]);
    expect(joinAllmanBraces(['x = foo();', 'class A', '  extends B', '{'])).toEqual([
      'x = foo();',
      'class A extends B {',
      '',
      '',
    ]);
  });

  it('joins after a Rust where clause ending with a comma, not after other commas', () => {
    expect(joinAllmanBraces(['fn f<T>(x: T)', 'where', '    T: Clone,', '{'])).toEqual([
      'fn f<T>(x: T) where T: Clone, {',
      '',
      '',
      '',
    ]);
    expect(joinAllmanBraces(['a,', '{'])).toEqual(['a,', '{']);
  });
});

describe('0.3.2: multi-line declaration headers before an Allman brace', () => {
  it('Java: class extends/implements, interface, constructor and method parameters', () => {
    const r = expectSameAsOneLine(
      createJavaParserPlugin,
      'Shop.java',
      [
        'public class Shop',
        '    extends Base',
        '    implements Runnable, Closeable',
        '{',
        '    public Shop(',
        '        String name,',
        '        int size)',
        '    {',
        '    }',
        '    public int total(',
        '        int a,',
        '        int b)',
        '        throws IOException',
        '    {',
        '        return a + b;',
        '    }',
        '}',
        'public interface Repo',
        '    extends Base',
        '{',
        '    void save(String id);',
        '}',
      ].join('\n'),
      [
        'public class Shop extends Base implements Runnable, Closeable {',
        '',
        '',
        '',
        '    public Shop(String name, int size) {',
        '',
        '',
        '',
        '    }',
        '    public int total(int a, int b) throws IOException {',
        '',
        '',
        '',
        '',
        '        return a + b;',
        '    }',
        '}',
        'public interface Repo extends Base {',
        '',
        '',
        '    void save(String id);',
        '}',
      ].join('\n')
    );
    expect(r.classes.map((c) => [c.name, c.extends, c.implements, c.loc])).toEqual([
      ['Shop', 'Base', ['Runnable', 'Closeable'], 17],
    ]);
    expect(r.classes[0]!.methods.map((m) => [m.name, m.params.map((p) => p.name)])).toEqual([
      ['Shop', ['name', 'size']],
      ['total', ['a', 'b']],
    ]);
    expect(r.interfaces.map((i) => [i.name, i.extends])).toEqual([['Repo', ['Base']]]);
  });

  it('C#: base list split after the colon, and a multi-line parameter list', () => {
    const r = expectSameAsOneLine(
      createCsharpParserPlugin,
      'Shop.cs',
      [
        'namespace App',
        '{',
        '    public class Shop :',
        '        IShop,',
        '        IDisposable',
        '    {',
        '        public int Total(',
        '            int a,',
        '            int b)',
        '        {',
        '            return a + b;',
        '        }',
        '    }',
        '    public interface IShop',
        '        : IBase',
        '    {',
        '        int Total(int a, int b);',
        '    }',
        '}',
      ].join('\n'),
      [
        'namespace App {',
        '',
        '    public class Shop : IShop, IDisposable {',
        '',
        '',
        '',
        '        public int Total(int a, int b) {',
        '',
        '',
        '',
        '            return a + b;',
        '        }',
        '    }',
        '    public interface IShop : IBase {',
        '',
        '',
        '        int Total(int a, int b);',
        '    }',
        '}',
      ].join('\n')
    );
    expect(r.classes.map((c) => [c.name, c.implements, c.methods.map((m) => m.name)])).toEqual([
      ['Shop', ['IShop', 'IDisposable'], ['Total']],
    ]);
    expect(r.interfaces.map((i) => i.name)).toEqual(['IShop']);
  });

  it('PHP: class extends/implements, method and function with multi-line parameters', () => {
    const r = expectSameAsOneLine(
      createPhpParserPlugin,
      'Shop.php',
      [
        '<?php',
        'class Shop',
        '    extends Base',
        '    implements Countable',
        '{',
        '    public function total(',
        '        int $a,',
        '        int $b',
        '    ): int',
        '    {',
        '        return $a + $b;',
        '    }',
        '}',
        'function helper(',
        '    string $x',
        '): string',
        '{',
        '    return $x;',
        '}',
      ].join('\n'),
      [
        '<?php',
        'class Shop extends Base implements Countable {',
        '',
        '',
        '',
        '    public function total(int $a, int $b): int {',
        '',
        '',
        '',
        '',
        '        return $a + $b;',
        '    }',
        '}',
        'function helper(string $x): string {',
        '',
        '',
        '',
        '    return $x;',
        '}',
      ].join('\n')
    );
    expect(r.classes.map((c) => [c.name, c.extends, c.methods.map((m) => m.name)])).toEqual([
      ['Shop', 'Base', ['total']],
    ]);
    expect(r.functions.map((f) => f.name)).toEqual(['helper']);
  });

  it('TypeScript: class, interface, method and function with multi-line headers', () => {
    const r = expectSameAsOneLine(
      createTypescriptParserPlugin,
      'shop.ts',
      [
        'export class Shop',
        '  extends Base',
        '  implements Countable',
        '{',
        '  total(',
        '    a: number,',
        '    b: number,',
        '  ): number',
        '  {',
        '    return a + b;',
        '  }',
        '}',
        'export function helper(',
        '  x: string,',
        '): string',
        '{',
        '  return x;',
        '}',
        'export interface Repo',
        '  extends Base',
        '{',
        '  save(id: string): void;',
        '}',
      ].join('\n'),
      [
        'export class Shop extends Base implements Countable {',
        '',
        '',
        '',
        '  total(a: number, b: number): number {',
        '',
        '',
        '',
        '',
        '    return a + b;',
        '  }',
        '}',
        'export function helper(x: string): string {',
        '',
        '',
        '',
        '  return x;',
        '}',
        'export interface Repo extends Base {',
        '',
        '',
        '  save(id: string): void;',
        '}',
      ].join('\n')
    );
    expect(r.classes.map((c) => [c.name, c.extends, c.methods.map((m) => m.name)])).toEqual([
      ['Shop', 'Base', ['total']],
    ]);
    expect(r.functions.map((f) => f.name)).toEqual(['helper']);
    expect(r.interfaces.map((i) => i.name)).toEqual(['Repo']);
  });

  it('Kotlin: primary constructor and supertypes over several lines', () => {
    const r = expectSameAsOneLine(
      createKotlinParserPlugin,
      'Shop.kt',
      [
        'class Shop(',
        '    val name: String,',
        '    val size: Int',
        ') : Base(), Countable',
        '{',
        '    fun total(',
        '        a: Int,',
        '        b: Int',
        '    ): Int',
        '    {',
        '        return a + b',
        '    }',
        '}',
      ].join('\n'),
      [
        'class Shop(val name: String, val size: Int) : Base(), Countable {',
        '',
        '',
        '',
        '',
        '    fun total(a: Int, b: Int): Int {',
        '',
        '',
        '',
        '',
        '        return a + b',
        '    }',
        '}',
      ].join('\n')
    );
    expect(r.functions).toHaveLength(0);
    expect(r.classes.map((c) => [c.name, c.extends, c.loc, c.methods.map((m) => m.name)])).toEqual([
      ['Shop', 'Base', 13, ['total']],
    ]);
  });

  it('Swift: inheritance list and parameters over several lines', () => {
    const r = expectSameAsOneLine(
      createSwiftParserPlugin,
      'Shop.swift',
      [
        'public class Shop:',
        '    Base,',
        '    Countable',
        '{',
        '    public func total(',
        '        a: Int,',
        '        b: Int',
        '    ) -> Int',
        '    {',
        '        return a + b',
        '    }',
        '}',
      ].join('\n'),
      [
        'public class Shop: Base, Countable {',
        '',
        '',
        '',
        '    public func total(a: Int, b: Int) -> Int {',
        '',
        '',
        '',
        '',
        '        return a + b',
        '    }',
        '}',
      ].join('\n')
    );
    expect(r.functions).toHaveLength(0);
    expect(r.classes.map((c) => [c.name, c.methods.map((m) => m.name)])).toEqual([
      ['Shop', ['total']],
    ]);
  });

  it('Dart: extends/implements and a trailing-comma parameter list', () => {
    const r = expectSameAsOneLine(
      createDartParserPlugin,
      'shop.dart',
      [
        'class Shop',
        '    extends Base',
        '    implements Countable',
        '{',
        '  int total(',
        '    int a,',
        '    int b,',
        '  )',
        '  {',
        '    return a + b;',
        '  }',
        '}',
      ].join('\n'),
      [
        'class Shop extends Base implements Countable {',
        '',
        '',
        '',
        '  int total(int a, int b) {',
        '',
        '',
        '',
        '',
        '    return a + b;',
        '  }',
        '}',
      ].join('\n')
    );
    expect(r.functions).toHaveLength(0);
    expect(r.classes.map((c) => [c.name, c.extends, c.methods.map((m) => m.name)])).toEqual([
      ['Shop', 'Base', ['total']],
    ]);
  });

  it('Rust: impl ... for on two lines, and a where clause', () => {
    const r = expectSameAsOneLine(
      createRustParserPlugin,
      'shop.rs',
      [
        'pub struct Shop',
        '{',
        '    pub name: String,',
        '}',
        'impl<T> Countable',
        '    for Shop',
        '{',
        '    fn count(&self) -> usize',
        '    {',
        '        0',
        '    }',
        '}',
        'pub fn total<T>(',
        '    a: T,',
        '    b: T,',
        ') -> T',
        'where',
        '    T: Add<Output = T>,',
        '{',
        '    a + b',
        '}',
      ].join('\n'),
      [
        'pub struct Shop {',
        '',
        '    pub name: String,',
        '}',
        'impl<T> Countable for Shop {',
        '',
        '',
        '    fn count(&self) -> usize {',
        '',
        '        0',
        '    }',
        '}',
        'pub fn total<T>(a: T, b: T) -> T where T: Add<Output = T>, {',
        '',
        '',
        '',
        '',
        '',
        '',
        '    a + b',
        '}',
      ].join('\n')
    );
    expect(r.functions.map((f) => f.name)).toEqual(['total']);
    expect(r.structs!.map((s) => [s.name, s.methods.map((m) => m.name)])).toEqual([
      ['Shop', ['count']],
    ]);
  });
});

describe('0.3.2: Java enum constants on one line', () => {
  const parse = (code: string) => parserOf(createJavaParserPlugin).parse(code, 'E.java');

  it('enum declared on a single line', () => {
    expect(
      parse('public enum Color { RED, GREEN, BLUE }').enums.map((e) => [e.name, e.members])
    ).toEqual([['Color', ['RED', 'GREEN', 'BLUE']]]);
  });

  it('several constants on one line, with arguments, bodies and members after `;`', () => {
    const r = parse(
      [
        'enum Size',
        '{',
        '    SMALL, MEDIUM, LARGE;',
        '    public boolean big() { return this == LARGE; }',
        '}',
        'enum Level {',
        '    LOW(1), MID(2),',
        '    @Deprecated HIGH(3) { int f() { return 1; } };',
        '    private final int v;',
        '    Level(int v) { this.v = v; }',
        '}',
        'enum Planet { Mercury, Venus, }',
        'enum Empty { ; void f() {} }',
      ].join('\n')
    );
    expect(r.enums.map((e) => [e.name, e.members])).toEqual([
      ['Size', ['SMALL', 'MEDIUM', 'LARGE']],
      ['Level', ['LOW', 'MID', 'HIGH']],
      ['Planet', ['Mercury', 'Venus']],
      ['Empty', []],
    ]);
  });
});

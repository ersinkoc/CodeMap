/**
 * Regression tests (0.3.4):
 * - heritage lists are split at top-level commas only, so generic arguments
 *   (`Map<K, V>`, `Generic[K, V]`) are no longer cut in two;
 * - a Dart class whose `extends` has generic arguments with a space is found;
 * - a K&R header spanning several lines (`{` on its last line) is joined like
 *   the Allman one, instead of the class disappearing from the map.
 */
import { describe, it, expect } from 'vitest';
import type { CodemapPlugin, CodemapKernel, LanguageParser } from '../../src/types.js';
import { joinAllmanBraces } from '../../src/utils/brace-counter.js';
import { splitTopLevel } from '../../src/utils/type-truncator.js';
import { createTypescriptParserPlugin } from '../../src/plugins/core/typescript-parser.js';
import { createCsharpParserPlugin } from '../../src/plugins/optional/csharp-parser.js';
import { createJavaParserPlugin } from '../../src/plugins/optional/java-parser.js';
import { createKotlinParserPlugin } from '../../src/plugins/optional/kotlin-parser.js';
import { createSwiftParserPlugin } from '../../src/plugins/optional/swift-parser.js';
import { createDartParserPlugin } from '../../src/plugins/optional/dart-parser.js';
import { createPythonParserPlugin } from '../../src/plugins/optional/python-parser.js';

function parserOf(factory: () => CodemapPlugin): LanguageParser {
  let captured: LanguageParser | undefined;
  factory().install({
    registerParser: (p: LanguageParser) => (captured = p),
  } as unknown as CodemapKernel);
  return captured!;
}

const classes = (factory: () => CodemapPlugin, file: string, src: string) =>
  parserOf(factory)
    .parse(src, file)
    .classes.map((c) => ({
      name: c.name,
      extends: c.extends,
      implements: c.implements,
      methods: c.methods.map((m) => m.name),
    }));

describe('0.3.4: splitTopLevel', () => {
  it('keeps commas inside <>, (), [] and {} with their item', () => {
    expect(splitTopLevel('Map<K, V>, Runnable')).toEqual(['Map<K, V>', 'Runnable']);
    expect(splitTopLevel(' Base<A, B>(x, y), Comparable<Pair<Int, Int>> ,')).toEqual([
      'Base<A, B>(x, y)',
      'Comparable<Pair<Int, Int>>',
    ]);
    expect(splitTopLevel('Generic[K, V], Base')).toEqual(['Generic[K, V]', 'Base']);
    expect(splitTopLevel('T extends { a: 1, b: 2 }, U')).toEqual(['T extends { a: 1, b: 2 }', 'U']);
  });

  it('does not treat the > of an arrow as a closing bracket', () => {
    expect(splitTopLevel('Fn<(Int) -> Unit, R>, X')).toEqual(['Fn<(Int) -> Unit, R>', 'X']);
    expect(splitTopLevel('T extends (a: A) => B, U')).toEqual(['T extends (a: A) => B', 'U']);
  });
});

describe('0.3.4: generic arguments in heritage lists', () => {
  it('TypeScript', () => {
    expect(
      classes(
        createTypescriptParserPlugin,
        'a.ts',
        'export class Store extends Base<A, B> implements Repo<User, string>, Disposable {\n  run(): void {}\n}\n'
      )
    ).toEqual([
      {
        name: 'Store',
        extends: 'Base<A,B>',
        implements: ['Repo<User, string>', 'Disposable'],
        methods: ['run'],
      },
    ]);
  });

  it('Java', () => {
    expect(
      classes(
        createJavaParserPlugin,
        'A.java',
        'public class Shop extends Base<? super T> implements Map<String, Integer>, Runnable {\n  public void run() {}\n}\n'
      )
    ).toEqual([
      {
        name: 'Shop',
        extends: 'Base',
        implements: ['Map<String, Integer>', 'Runnable'],
        methods: ['run'],
      },
    ]);
  });

  it('C#', () => {
    expect(
      classes(
        createCsharpParserPlugin,
        'a.cs',
        'public class Cache : Dictionary<string, int>, IDisposable {\n  public void Run() {}\n}\n'
      )
    ).toEqual([
      { name: 'Cache', extends: 'Dictionary', implements: ['IDisposable'], methods: ['Run'] },
    ]);
  });

  it('Kotlin', () => {
    expect(
      classes(
        createKotlinParserPlugin,
        'a.kt',
        'class Repo : Base<A, B>(), Comparable<Pair<Int, Int>>, Runnable {\n  fun run() {}\n}\n'
      )
    ).toEqual([
      { name: 'Repo', extends: 'Base', implements: ['Comparable', 'Runnable'], methods: ['run'] },
    ]);
  });

  it('Swift', () => {
    expect(
      classes(
        createSwiftParserPlugin,
        'a.swift',
        'class Cache: Store<Key, Value>, Codable {\n  func run() {}\n}\n'
      )
    ).toEqual([
      { name: 'Cache', extends: 'Store<Key, Value>', implements: ['Codable'], methods: ['run'] },
    ]);
  });

  it('Dart (class with generic extends was missing)', () => {
    expect(
      classes(
        createDartParserPlugin,
        'a.dart',
        'class Repo extends Base<A, B> with Mix<X, Y> implements Cmp<Pair<int, int>>, Runnable {\n  void run() {}\n}\n'
      )
    ).toEqual([
      {
        name: 'Repo',
        extends: 'Base',
        implements: ['Mix<X, Y>', 'Cmp<Pair<int, int>>', 'Runnable'],
        methods: ['run'],
      },
    ]);
  });

  it('Python', () => {
    expect(
      classes(
        createPythonParserPlugin,
        'a.py',
        'class Cache(Generic[K, V], Base):\n    def run(self):\n        pass\n'
      )
    ).toEqual([
      { name: 'Cache', extends: 'Generic[K, V]', implements: ['Base'], methods: ['run'] },
    ]);
  });
});

describe('0.3.4: K&R headers spanning several lines', () => {
  it('joins the header lines onto the first one and keeps the line count', () => {
    expect(
      joinAllmanBraces(['public class A', '    extends B', '    implements C {', '}'])
    ).toEqual(['public class A extends B implements C {', '', '', '}']);
    expect(joinAllmanBraces(['class A', '    : Base,', '      IFoo {', '}'])).toEqual([
      'class A : Base, IFoo {',
      '',
      '',
      '}',
    ]);
  });

  it('leaves statements and ordinary multi-line calls alone', () => {
    const untouched = [
      ['x = foo();', 'if (a) {', '}'],
      ['foo(', '  () => {', '  })'],
      ['const f = (', '  a: string,', '): void => {', '}'],
      ['class A:', '    d = {', '    }'],
    ];
    for (const lines of untouched) expect(joinAllmanBraces(lines)).toEqual(lines);
  });

  it('finds Java, C# and TypeScript classes written this way', () => {
    expect(
      classes(
        createJavaParserPlugin,
        'A.java',
        'public class Shop\n    extends Base\n    implements Runnable, Closeable {\n  public void run() {}\n}\n'
      )
    ).toEqual([
      { name: 'Shop', extends: 'Base', implements: ['Runnable', 'Closeable'], methods: ['run'] },
    ]);
    expect(
      classes(
        createCsharpParserPlugin,
        'a.cs',
        'public class Cache\n    : Base,\n      IDisposable {\n  public void Run() {}\n}\n'
      )
    ).toEqual([{ name: 'Cache', extends: 'Base', implements: ['IDisposable'], methods: ['Run'] }]);
    const ts = parserOf(createTypescriptParserPlugin).parse(
      'export class Store\n  extends Base\n  implements Repo, Disposable {\n  run(): void {}\n}\n',
      'a.ts'
    );
    expect(ts.classes.map((c) => [c.name, c.extends, c.implements, c.loc])).toEqual([
      ['Store', 'Base', ['Repo', 'Disposable'], 5],
    ]);
  });
});

describe('0.3.4: K&R join never starts inside a parameter list', () => {
  it('leaves a destructured parameter list with a `key: value` line alone', () => {
    const lines = [
      'export function F({',
      '  a = false,',
      "  '': b,",
      '  c,',
      '}: Props): R {',
      '  return x',
      '}',
    ];
    expect(joinAllmanBraces(lines)).toEqual(lines);
  });
});

describe('0.3.4: K&R join leaves object literals alone', () => {
  it('does not join object literal lines whose blanked quoted keys start with `:`', () => {
    const lines = [
      '    return {',
      '      ref: () => {},',
      '      role:         ,',
      '                  :      ,',
      '      style: {',
      '      },',
      '    }',
    ];
    expect(joinAllmanBraces(lines)).toEqual(lines);
  });

  it('joins a Java method header continued by `throws`', () => {
    expect(joinAllmanBraces(['  public void run()', '      throws IOException {', '  }'])).toEqual([
      '  public void run() throws IOException {',
      '',
      '  }',
    ]);
  });
});

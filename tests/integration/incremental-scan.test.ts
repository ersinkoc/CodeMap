import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupKernel } from '../../src/kernel.js';
import { loadConfig } from '../../src/config.js';
import type { CodemapConfig } from '../../src/types.js';

describe('Incremental Scan', () => {
  let dir: string;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function setup(): { project: string; config: CodemapConfig } {
    dir = mkdtempSync(join(tmpdir(), 'codemap-incr-'));
    const project = join(dir, 'proj');
    mkdirSync(project);
    writeFileSync(join(project, 'a.ts'), 'export function a() {}\n');
    writeFileSync(join(project, 'b.ts'), "import { a } from './a';\nexport const b = a;\n");
    const config = loadConfig(project, { root: '.', incremental: true });
    return { project, config };
  }

  it('writes the cache inside the configured output directory, never next to the project', async () => {
    const { project, config } = setup();
    const result = await setupKernel(config).scan();

    expect(existsSync(join(project, '.codemap', 'cache.json'))).toBe(true);
    expect(existsSync(join(dir, '.codemap'))).toBe(false);
    // First run has no cache to reuse
    expect(result.stats.incremental).toBe(false);
    expect(result.stats.changedFiles).toBeUndefined();
  });

  it('re-parses only changed files and produces the same map as a full scan', async () => {
    const { project, config } = setup();
    await setupKernel(config).scan();

    const second = await setupKernel(config).scan();
    expect(second.stats.incremental).toBe(true);
    expect(second.stats.changedFiles).toBe(0);

    writeFileSync(join(project, 'a.ts'), 'export function a() {}\nexport function added() {}\n');
    const third = await setupKernel(config).scan();
    expect(third.stats.changedFiles).toBe(1);
    expect(third.files.find((f) => f.path === 'a.ts')!.functions.map((f) => f.name)).toEqual([
      'a',
      'added',
    ]);

    const full = await setupKernel({ ...config, incremental: false }).scan();
    expect(third.files).toEqual(full.files);
    expect(third.output).toBe(full.output);
  });

  it('ignores a corrupt or foreign-format cache and rewrites it', async () => {
    const { project, config } = setup();
    mkdirSync(join(project, '.codemap'));
    writeFileSync(join(project, '.codemap', 'cache.json'), 'not json');
    const r1 = await setupKernel(config).scan();
    expect(r1.stats.incremental).toBe(false);

    writeFileSync(
      join(project, '.codemap', 'cache.json'),
      JSON.stringify({ timestamp: 'x', files: { 'a.ts': 'oldhash' } })
    );
    const r2 = await setupKernel(config).scan();
    expect(r2.stats.incremental).toBe(false);
    expect(JSON.parse(readFileSync(join(project, '.codemap', 'cache.json'), 'utf-8')).version).toBe(
      7
    );

    // 0.3.0 (version 2), 0.3.1 (version 3), 0.3.2-0.3.3 (version 4), 0.3.4 (version 5) and 0.3.5-0.5.1 (version 6)
    // caches hold parse results from the older parsers: re-parse everything.
    for (const old of [2, 3, 4, 5, 6]) {
      const cached = JSON.parse(readFileSync(join(project, '.codemap', 'cache.json'), 'utf-8')) as {
        version: number;
      };
      writeFileSync(
        join(project, '.codemap', 'cache.json'),
        JSON.stringify({ ...cached, version: old })
      );
      const r3 = await setupKernel(config).scan();
      expect(r3.stats.incremental).toBe(false);
    }
  });

  it('re-parses a file when the parser handling it changes', async () => {
    const { project, config } = setup();
    await setupKernel(config).scan();
    const cachePath = join(project, '.codemap', 'cache.json');
    const cache = JSON.parse(readFileSync(cachePath, 'utf-8'));
    cache.files['a.ts'].parser = 'other-parser';
    writeFileSync(cachePath, JSON.stringify(cache));
    const r = await setupKernel(config).scan();
    expect(r.stats.changedFiles).toBe(1);
  });
});

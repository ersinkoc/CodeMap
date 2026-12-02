// Smoke test against the installed archive (ESM): scan a small project.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { scan, codemap, createPlugin, CodemapError, ScanError } from '@oxog/codemap';
import { createGoParserPlugin, analyzeCode, getCorePlugins } from '@oxog/codemap/plugins';

const dir = mkdtempSync(join(tmpdir(), 'codemap-smoke-esm-'));
try {
  mkdirSync(join(dir, 'lib'));
  writeFileSync(
    join(dir, 'a.ts'),
    "import React, { useState } from 'react';\nimport { b } from './lib/b';\nexport class Repo<T extends { id: string }> extends Base<T> {\n  get(id: string): T { return x; }\n}\nexport const use = b;\n"
  );
  writeFileSync(join(dir, 'lib', 'b.ts'), 'export const b = 1;\nexport const unused = 2;\n');
  writeFileSync(join(dir, 'main.go'), 'package main\n\nfunc Main() {}\n');

  const result = await scan(dir);
  assert.equal(result.stats.fileCount, 3);
  assert.deepEqual(
    result.files.map((f) => f.path),
    ['a.ts', 'lib/b.ts', 'main.go']
  );
  assert.deepEqual(result.externalDeps.react, ['React', 'useState']);
  assert.ok(result.output.includes('## UNUSED EXPORTS'), 'output includes code analysis');
  assert.equal(result.files[0].classes[0].name, 'Repo');

  const built = await codemap().root(dir).format('json').languages(['typescript']).scan();
  assert.equal(JSON.parse(built.output).files.length, 2);

  assert.equal(typeof createGoParserPlugin().install, 'function');
  assert.equal(getCorePlugins().length, 2);
  assert.ok(analyzeCode(result).unusedExports.some((u) => u.name === 'unused'));
  assert.equal(createPlugin({ name: 'x', version: '1', install() {} }).name, 'x');

  await assert.rejects(
    scan(join(dir, 'missing')),
    (err) => err instanceof ScanError && err instanceof CodemapError
  );
  console.log('ESM smoke ok');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// Runs the installed `codemap` bin the way users do (node_modules/.bin).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const bin = join(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'codemap.cmd' : 'codemap'
);
const { version } = JSON.parse(
  readFileSync(join(process.cwd(), 'node_modules/@oxog/codemap/package.json'), 'utf8')
);

assert.equal(execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim(), version);
assert.ok(execFileSync(bin, ['--help'], { encoding: 'utf8' }).includes('codemap <command>'));

const dir = mkdtempSync(join(tmpdir(), 'codemap-smoke-bin-'));
try {
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'index.ts'), 'export function main(): void {}\n');
  const out = execFileSync(bin, ['--format=compact,json'], { cwd: dir, encoding: 'utf8' });
  assert.ok(out.includes('Scan complete: 1 files'), out);
  assert.ok(readFileSync(join(dir, '.codemap', 'map.txt'), 'utf8').includes('main'));
  assert.ok(existsSync(join(dir, '.codemap', 'map.json')));

  const bad = spawnSync(bin, ['--format=yaml'], { cwd: dir, encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr.includes('Invalid format type: yaml'));
  console.log('bin smoke ok');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

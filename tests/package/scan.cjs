// Smoke test against the installed archive (CommonJS).
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { scan, ConfigError, defineConfig } = require('@oxog/codemap');
const { createPythonParserPlugin } = require('@oxog/codemap/plugins');

(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'codemap-smoke-cjs-'));
  try {
    writeFileSync(join(dir, 'app.py'), 'class App:\n    def run(self):\n        pass\n');
    writeFileSync(join(dir, 'util.cjs'), 'function helper() {}\nmodule.exports = { helper };\n');
    const result = await scan(dir, { format: 'markdown' });
    assert.deepEqual(
      result.files.map((f) => f.path),
      ['app.py', 'util.cjs']
    );
    assert.equal(result.files[0].classes[0].methods[0].name, 'run');
    assert.ok(result.output.startsWith('#'));
    assert.equal(typeof createPythonParserPlugin().install, 'function');
    assert.throws(() => defineConfig({ format: 'yaml' }), ConfigError);
    console.log('CJS smoke ok');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

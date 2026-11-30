import { describe, it, expect } from 'vitest';
import { join, resolve } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { displayRoot } from '../../../src/utils/display-path.js';
import { scan } from '../../../src/index.js';

describe('displayRoot', () => {
  const cwd = resolve('/work/project');

  it('shows roots inside cwd relative to it', () => {
    expect(displayRoot(join(cwd, 'src'), cwd)).toBe('./src');
    expect(displayRoot(join(cwd, 'packages', 'a'), cwd)).toBe('./packages/a');
    expect(displayRoot(cwd, cwd)).toBe('.');
  });

  it('leaves roots outside cwd and relative roots unchanged', () => {
    expect(displayRoot(resolve('/elsewhere/src'), cwd)).toBe(resolve('/elsewhere/src'));
    expect(displayRoot('./src', cwd)).toBe('./src');
  });

  it('uses process.cwd() by default', () => {
    expect(displayRoot(join(process.cwd(), 'lib'))).toBe('./lib');
  });

  it('keeps machine-specific absolute paths out of generated map headers', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'codemap-display-'));
    const old = process.cwd();
    try {
      writeFileSync(join(dir, 'a.ts'), 'export const a = 1;\n');
      process.chdir(dir);
      for (const format of ['compact', 'markdown', 'llms-txt'] as const) {
        const r = await scan('.', { format });
        expect(r.output).not.toContain(dir);
      }
      expect((await scan('.', { format: 'compact' })).output).toContain('# CODEMAP — .\n');
    } finally {
      process.chdir(old);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

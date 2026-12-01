/**
 * A file that disappears (or becomes unreadable) between the directory walk
 * and parsing is skipped instead of failing the scan.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as ScannerModule from '../../src/scanner.js';

vi.mock('../../src/scanner.js', async () => {
  const actual = await vi.importActual<typeof ScannerModule>('../../src/scanner.js');
  return {
    ...actual,
    readSourceFile: (absolutePath: string) =>
      absolutePath.endsWith('gone.ts') ? null : actual.readSourceFile(absolutePath),
  };
});

const { scan } = await import('../../src/index.js');

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

describe('kernel scan with an unreadable file', () => {
  it('skips files whose content cannot be read', async () => {
    dir = mkdtempSync(join(tmpdir(), 'codemap-unreadable-'));
    writeFileSync(join(dir, 'kept.ts'), 'export const kept = 1;\n');
    writeFileSync(join(dir, 'gone.ts'), 'export const gone = 1;\n');
    const result = await scan(dir);
    expect(result.files.map((f) => f.path)).toEqual(['kept.ts']);
  });
});

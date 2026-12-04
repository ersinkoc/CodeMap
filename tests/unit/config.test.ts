import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  defineConfig,
  loadConfig,
  loadConfigAsync,
  loadConfigModule,
  parseFormatString,
  scanOptionsToConfig,
  DEFAULT_CONFIG,
} from '../../src/config.js';
import { ConfigError } from '../../src/errors.js';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as nodeFs from 'node:fs';
import * as nodePath from 'node:path';

describe('defineConfig', () => {
  it('should pass through valid config', () => {
    const config = { root: './src', format: 'compact' as const };
    const result = defineConfig(config);
    expect(result).toEqual(config);
  });

  it('should throw ConfigError for invalid format', () => {
    expect(() => defineConfig({ format: 'yaml' as never })).toThrow(ConfigError);
  });

  it('should throw ConfigError for invalid language', () => {
    expect(() => defineConfig({ languages: ['brainfuck' as never] })).toThrow(ConfigError);
  });

  it('should accept valid array of formats', () => {
    const config = { format: ['compact', 'json'] as const };
    const result = defineConfig(config);
    expect(result).toEqual(config);
  });

  it('should accept valid languages', () => {
    const config = { languages: ['typescript', 'go', 'python'] as const };
    const result = defineConfig(config);
    expect(result).toEqual(config);
  });
});

describe('parseFormatString', () => {
  it('should parse comma-separated formats', () => {
    const result = parseFormatString('compact,json');
    expect(result).toEqual(['compact', 'json']);
  });

  it('should reject unknown formats instead of silently dropping them', () => {
    // Previously `--format=jsn` became [] and the CLI wrote no map at all.
    expect(() => parseFormatString('compact,yaml,json')).toThrow(ConfigError);
    expect(() => parseFormatString('jsn')).toThrow(/Invalid format type: jsn/);
  });

  it('should handle whitespace around formats', () => {
    const result = parseFormatString(' compact , json ');
    expect(result).toEqual(['compact', 'json']);
  });

  it('should reject an empty format list', () => {
    expect(() => parseFormatString(' , ')).toThrow(/No output format/);
  });
});

describe('DEFAULT_CONFIG', () => {
  it('should have correct defaults', () => {
    expect(DEFAULT_CONFIG.root).toBe('./src');
    expect(DEFAULT_CONFIG.output).toBe('.codemap');
    expect(DEFAULT_CONFIG.format).toBe('compact');
    expect(DEFAULT_CONFIG.incremental).toBe(false);
    expect(DEFAULT_CONFIG.complexity).toBe(false);
    expect(DEFAULT_CONFIG.tokenCounts).toBe(true);
    expect(DEFAULT_CONFIG.monorepo).toBe(false);
  });
});

describe('loadConfig', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'codemap-test-'));
  });

  it('should use defaults when no config files exist', () => {
    const config = loadConfig(tempDir);
    expect(config.format).toBe('compact');
    expect(config.incremental).toBe(false);
    expect(config.complexity).toBe(false);
    expect(config.tokenCounts).toBe(true);
    expect(config.monorepo).toBe(false);
  });

  it('should load .codemaprc config', () => {
    writeFileSync(join(tempDir, '.codemaprc'), JSON.stringify({ format: 'json' }));
    const config = loadConfig(tempDir);
    expect(config.format).toBe('json');
  });

  it('should load package.json codemap field', () => {
    writeFileSync(
      join(tempDir, 'package.json'),
      JSON.stringify({ name: 'test', codemap: { complexity: true } })
    );
    const config = loadConfig(tempDir);
    expect(config.complexity).toBe(true);
  });

  it('should apply CLI overrides over file configs', () => {
    writeFileSync(join(tempDir, '.codemaprc'), JSON.stringify({ format: 'json' }));
    const config = loadConfig(tempDir, { format: 'markdown' });
    expect(config.format).toBe('markdown');
  });

  it('should resolve root to absolute path', () => {
    const config = loadConfig(tempDir);
    const { isAbsolute } = nodePath;
    expect(isAbsolute(config.root)).toBe(true);
  });

  it('should report a malformed .codemaprc instead of silently using defaults', () => {
    writeFileSync(join(tempDir, '.codemaprc'), 'not json{{{');
    expect(() => loadConfig(tempDir)).toThrow(ConfigError);
    expect(() => loadConfig(tempDir)).toThrow(/Invalid \.codemaprc/);
  });

  it('should reject a .codemaprc that is not a JSON object', () => {
    writeFileSync(join(tempDir, '.codemaprc'), '[1, 2]');
    expect(() => loadConfig(tempDir)).toThrow(/expected a JSON object/);
  });

  it('should reject an empty format array', () => {
    expect(() => loadConfig(tempDir, { format: [] })).toThrow(/At least one output format/);
  });

  it('should ignore package.json without codemap field', () => {
    writeFileSync(
      join(tempDir, 'package.json'),
      JSON.stringify({ name: 'test', version: '1.0.0' })
    );
    const config = loadConfig(tempDir);
    expect(config.format).toBe('compact');
  });

  it('should ignore package.json with non-object codemap field', () => {
    writeFileSync(
      join(tempDir, 'package.json'),
      JSON.stringify({ name: 'test', codemap: 'not-an-object' })
    );
    const config = loadConfig(tempDir);
    expect(config.format).toBe('compact');
  });

  it('should ignore malformed package.json', () => {
    writeFileSync(join(tempDir, 'package.json'), 'not json{{{');
    const config = loadConfig(tempDir);
    expect(config.format).toBe('compact');
  });

  it('should try to load codemap.config.js file', () => {
    writeFileSync(join(tempDir, 'codemap.config.js'), 'export default { root: "./lib" };');
    // loadConfigFile tries to parse it but can't eval safely, so returns {}
    const config = loadConfig(tempDir);
    // The JS config is effectively a no-op (can't be parsed), so defaults apply
    expect(config.format).toBe('compact');
  });

  it('should handle codemap.config.js that cannot be read', () => {
    // Create a directory named codemap.config.js so readFileSync throws
    const { mkdirSync } = nodeFs;
    mkdirSync(join(tempDir, 'codemap.config.js'));
    const config = loadConfig(tempDir);
    expect(config.format).toBe('compact');
  });

  it('should resolve output to absolute path', () => {
    const config = loadConfig(tempDir);
    const { isAbsolute } = nodePath;
    expect(isAbsolute(config.output)).toBe(true);
  });
});

describe('scanOptionsToConfig', () => {
  it('should return only root when no options given', () => {
    const result = scanOptionsToConfig('/my/root');
    expect(result).toEqual({ root: '/my/root' });
  });

  it('should return only root when options is undefined', () => {
    const result = scanOptionsToConfig('/my/root', undefined);
    expect(result).toEqual({ root: '/my/root' });
  });

  it('should convert all scan options to config', () => {
    const result = scanOptionsToConfig('/my/root', {
      format: 'json',
      incremental: true,
      complexity: true,
      tokenCounts: false,
      monorepo: true,
      ignore: ['dist/**'],
      languages: ['typescript', 'go'],
    });
    expect(result).toEqual({
      root: '/my/root',
      format: 'json',
      incremental: true,
      complexity: true,
      tokenCounts: false,
      monorepo: true,
      ignore: ['dist/**'],
      languages: ['typescript', 'go'],
    });
  });

  it('should only include defined options', () => {
    const result = scanOptionsToConfig('/root', {
      format: 'compact',
    });
    expect(result).toEqual({
      root: '/root',
      format: 'compact',
    });
    expect(result).not.toHaveProperty('incremental');
    expect(result).not.toHaveProperty('complexity');
  });
});

describe('loadConfigAsync / loadConfigModule', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'codemap-cfgmod-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads codemap.config.mjs (what `codemap init` generates)', async () => {
    writeFileSync(
      join(dir, 'codemap.config.mjs'),
      "export default { root: './lib', format: ['json'] };\n"
    );
    const config = await loadConfigAsync(dir);
    expect(config.root).toBe(join(dir, 'lib'));
    expect(config.format).toEqual(['json']);
  });

  it('loads codemap.config.ts with a default export', async () => {
    writeFileSync(
      join(dir, 'codemap.config.ts'),
      "const cfg: { root: string; complexity: boolean } = { root: './app', complexity: true };\nexport default cfg;\n"
    );
    const config = await loadConfigModule(dir);
    expect(config).toEqual({ root: './app', complexity: true });
  });

  it('CLI overrides win over the config module, which wins over .codemaprc', async () => {
    writeFileSync(join(dir, '.codemaprc'), JSON.stringify({ format: 'markdown', root: './rc' }));
    writeFileSync(
      join(dir, 'codemap.config.mjs'),
      "export default { format: 'json', root: './mod' };\n"
    );
    const config = await loadConfigAsync(dir, { root: './cli' });
    expect(config.format).toBe('json');
    expect(config.root).toBe(join(dir, 'cli'));
  });

  it('returns {} when no config module exists', async () => {
    expect(await loadConfigModule(dir)).toEqual({});
  });

  it('throws ConfigError for a module without a default object export', async () => {
    writeFileSync(join(dir, 'codemap.config.mjs'), 'export const root = 1;\n');
    await expect(loadConfigModule(dir)).rejects.toThrow(/must have a default export/);
  });

  it('throws ConfigError when the module fails to load', async () => {
    writeFileSync(join(dir, 'codemap.config.mjs'), "throw new Error('boom');\n");
    await expect(loadConfigModule(dir)).rejects.toThrow(ConfigError);
    await expect(loadConfigModule(dir)).rejects.toThrow(/Failed to load codemap.config.mjs/);
  });

  it('keeps lower-priority values for module keys that are undefined', async () => {
    writeFileSync(join(dir, '.codemaprc'), JSON.stringify({ root: './lib', format: 'json' }));
    writeFileSync(
      join(dir, 'codemap.config.mjs'),
      'export default { root: undefined, output: undefined, format: undefined, complexity: true };\n'
    );
    const config = await loadConfigAsync(dir, { monorepo: undefined });
    expect(config.root).toBe(join(dir, 'lib'));
    expect(config.output).toBe(join(dir, '.codemap'));
    expect(config.format).toBe('json');
    expect(config.complexity).toBe(true);
    expect(config.monorepo).toBe(false);
  });

  it('validates the module config', async () => {
    writeFileSync(join(dir, 'codemap.config.mjs'), "export default { format: 'yaml' };\n");
    await expect(loadConfigModule(dir)).rejects.toThrow(/Invalid format type: yaml/);
  });
});

describe('loadConfig edge cases', () => {
  it('treats an unreadable .codemaprc (e.g. a directory) as absent', () => {
    const d = mkdtempSync(join(tmpdir(), 'codemap-rcdir-'));
    try {
      mkdirSync(join(d, '.codemaprc'));
      expect(loadConfig(d).format).toBe('compact');
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
});

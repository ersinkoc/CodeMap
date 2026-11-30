import { describe, it, expect } from 'vitest';
import { createIncrementalPlugin } from '../../../src/plugins/optional/incremental.js';

describe('Incremental Plugin', () => {
  it('should have correct name and version', () => {
    const plugin = createIncrementalPlugin();
    expect(plugin.name).toBe('incremental');
    expect(plugin.version).toBe('1.0.0');
  });

  it('install should not throw', () => {
    const plugin = createIncrementalPlugin();
    expect(() => plugin.install({} as any)).not.toThrow();
  });

  it('should not write a cache itself (the kernel owns <output>/cache.json)', () => {
    // 0.2.0 wrote the cache to `<root>/../.codemap`, i.e. outside the project
    // when scanning `.`; the kernel now writes it to config.output.
    const plugin = createIncrementalPlugin();
    expect(plugin.onScanComplete).toBeUndefined();
  });
});

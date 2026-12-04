import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileWatcher, DEFAULT_POLL_INTERVAL } from '../../src/watcher.js';
import type { CodemapConfig, ScanResult } from '../../src/types.js';
import type { Kernel } from '../../src/kernel.js';
import type * as NodeFs from 'node:fs';

// Store the watch callback so we can trigger it in tests
let watchCallback: ((_eventType: string, filename: string | null) => void) | null = null;
let watchErrorCallback: ((err: Error) => void) | null = null;

// Mock fs.watch
vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof NodeFs>('node:fs');
  return {
    ...actual,
    statSync: vi.fn(actual.statSync),
    watch: vi.fn((_path: string, _options: any, callback: any) => {
      watchCallback = callback;
      const watcher = {
        on: vi.fn((event: string, cb: any) => {
          if (event === 'error') {
            watchErrorCallback = cb;
          }
        }),
        close: vi.fn(),
      };
      return watcher;
    }),
  };
});

const mockConfig: CodemapConfig = {
  root: './src',
  output: '.codemap',
  format: 'compact',
};

function createMockResult(): ScanResult {
  return {
    root: './src',
    timestamp: new Date().toISOString(),
    files: [],
    dependencyGraph: {},
    externalDeps: {},
    stats: {
      fileCount: 0,
      totalLoc: 0,
      totalTokens: 0,
      languageBreakdown: {},
      scanDurationMs: 10,
      incremental: false,
    },
  };
}

function createMockKernel(overrides?: Partial<Kernel>): Kernel {
  return {
    scan: vi.fn().mockResolvedValue(createMockResult()),
    use: vi.fn(),
    unregister: vi.fn(),
    listPlugins: vi.fn().mockReturnValue([]),
    registerParser: vi.fn(),
    getParser: vi.fn(),
    getParserForExtension: vi.fn(),
    listParsers: vi.fn().mockReturnValue([]),
    registerFormatter: vi.fn(),
    getFormatter: vi.fn(),
    listFormatters: vi.fn().mockReturnValue([]),
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    getConfig: vi.fn().mockReturnValue(mockConfig),
    updateConfig: vi.fn(),
    ...overrides,
  } as unknown as Kernel;
}

describe('createFileWatcher', () => {
  beforeEach(() => {
    watchCallback = null;
    watchErrorCallback = null;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('should return a watcher with on and close methods', () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    expect(watcher).toHaveProperty('on');
    expect(watcher).toHaveProperty('close');
    watcher.close();
  });

  it('should accept change listeners', () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const listener = vi.fn();
    watcher.on('change', listener);
    watcher.close();
  });

  it('should accept error listeners', () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const listener = vi.fn();
    watcher.on('error', listener);
    watcher.close();
  });

  it('should close without error', () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    expect(() => watcher.close()).not.toThrow();
  });

  it('should trigger scan after debounce when file changes', async () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const changeListener = vi.fn();
    watcher.on('change', changeListener);

    // Simulate a file change
    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }

    // Advance past debounce
    await vi.advanceTimersByTimeAsync(150);

    expect(kernel.scan).toHaveBeenCalled();
    watcher.close();
  });

  it('should debounce multiple rapid changes', async () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);

    if (watchCallback) {
      watchCallback('change', 'file1.ts');
      watchCallback('change', 'file2.ts');
      watchCallback('change', 'file3.ts');
    }

    await vi.advanceTimersByTimeAsync(150);

    // Should only scan once due to debounce
    expect(kernel.scan).toHaveBeenCalledTimes(1);
    watcher.close();
  });

  it('should call change listeners with event data after scan completes', async () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const changeListener = vi.fn();
    watcher.on('change', changeListener);

    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }

    await vi.advanceTimersByTimeAsync(150);

    expect(changeListener).toHaveBeenCalledTimes(1);
    const event = changeListener.mock.calls[0]![0];
    expect(event).toHaveProperty('changedFiles');
    expect(event).toHaveProperty('map');
    expect(event).toHaveProperty('timestamp');
    expect(event.changedFiles).toContain('test.ts');
    watcher.close();
  });

  it('should call error listeners when scan fails', async () => {
    const scanError = new Error('Scan failed');
    const kernel = createMockKernel({
      scan: vi.fn().mockRejectedValue(scanError),
    });
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const errorListener = vi.fn();
    watcher.on('error', errorListener);

    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }

    await vi.advanceTimersByTimeAsync(150);

    expect(errorListener).toHaveBeenCalledTimes(1);
    expect(errorListener).toHaveBeenCalledWith(scanError);
    watcher.close();
  });

  it('should handle non-Error thrown during scan', async () => {
    const kernel = createMockKernel({
      scan: vi.fn().mockRejectedValue('string error'),
    });
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const errorListener = vi.fn();
    watcher.on('error', errorListener);

    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }

    await vi.advanceTimersByTimeAsync(150);

    expect(errorListener).toHaveBeenCalledTimes(1);
    const err = errorListener.mock.calls[0]![0];
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('string error');
    watcher.close();
  });

  it('should ignore null filenames from watch callback', async () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);

    if (watchCallback) {
      watchCallback('change', null);
    }

    await vi.advanceTimersByTimeAsync(150);

    // No scan should occur because filename was null
    expect(kernel.scan).not.toHaveBeenCalled();
    watcher.close();
  });

  it('should not trigger concurrent scans (isScanning guard)', async () => {
    let scanResolve: (() => void) | null = null;
    const slowScan = vi.fn().mockImplementation(() => {
      return new Promise<ScanResult>((resolve) => {
        scanResolve = () => resolve(createMockResult());
      });
    });
    const kernel = createMockKernel({ scan: slowScan });
    const watcher = createFileWatcher(kernel, mockConfig, 50);

    // Trigger first change
    if (watchCallback) {
      watchCallback('change', 'file1.ts');
    }
    await vi.advanceTimersByTimeAsync(60);

    // First scan is now in progress
    expect(slowScan).toHaveBeenCalledTimes(1);

    // Trigger second change while first scan is in progress
    if (watchCallback) {
      watchCallback('change', 'file2.ts');
    }
    await vi.advanceTimersByTimeAsync(60);

    // Second scan should not start because isScanning is true
    expect(slowScan).toHaveBeenCalledTimes(1);

    // Resolve the first scan
    (scanResolve as (() => void) | null)?.();
    await vi.advanceTimersByTimeAsync(0);

    watcher.close();
  });

  it('should propagate fsWatcher errors to error listeners', () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const errorListener = vi.fn();
    watcher.on('error', errorListener);

    // Simulate a watcher error
    if (watchErrorCallback) {
      const err = new Error('Watch error');
      watchErrorCallback(err);
      expect(errorListener).toHaveBeenCalledWith(err);
    }

    watcher.close();
  });

  it('should report change-listener errors to error listeners and keep notifying', async () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);

    const throwingListener = vi.fn().mockImplementation(() => {
      throw new Error('Listener error');
    });
    const normalListener = vi.fn();
    const errorListener = vi.fn();

    watcher.on('change', throwingListener);
    watcher.on('change', normalListener);
    watcher.on('error', errorListener);

    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }

    await vi.advanceTimersByTimeAsync(150);

    expect(throwingListener).toHaveBeenCalled();
    // The second listener still gets called
    expect(normalListener).toHaveBeenCalled();
    // ...and the failure is not silently lost (0.2.0 swallowed it)
    expect(errorListener).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Listener error' })
    );
    watcher.close();
  });

  it('reports a rejecting async change listener to error listeners (not an unhandled rejection)', async () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const errorListener = vi.fn();
    watcher.on('change', async () => {
      throw new Error('Async listener error');
    });
    watcher.on('error', errorListener);

    watchCallback?.('change', 'test.ts');
    await vi.advanceTimersByTimeAsync(150);

    expect(errorListener).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Async listener error' })
    );
    watcher.close();
  });

  it('keeps notifying error listeners on fs.watch errors when one of them fails', async () => {
    const watcher = createFileWatcher(createMockKernel(), mockConfig, 100);
    const lastListener = vi.fn();
    watcher.on('error', async () => {
      throw new Error('Async error listener failed');
    });
    watcher.on('error', () => {
      throw new Error('Error listener failed');
    });
    watcher.on('error', lastListener);

    watchErrorCallback?.(new Error('EMFILE'));
    await vi.advanceTimersByTimeAsync(0);

    expect(lastListener).toHaveBeenCalledWith(expect.objectContaining({ message: 'EMFILE' }));
    watcher.close();
  });

  it('rescans for changes that arrive while a scan is running (0.2.0 dropped them)', async () => {
    let release!: () => void;
    const scan = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            release = () => r(createMockResult());
          })
      )
      .mockResolvedValue(createMockResult());
    const kernel = createMockKernel({ scan });
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const changes: string[][] = [];
    watcher.on('change', (e) => changes.push([...e.changedFiles]));

    watchCallback!('change', 'a.ts');
    await vi.advanceTimersByTimeAsync(150); // first scan starts and blocks
    expect(scan).toHaveBeenCalledTimes(1);

    watchCallback!('change', 'b.ts'); // arrives mid-scan
    await vi.advanceTimersByTimeAsync(150);
    expect(scan).toHaveBeenCalledTimes(1);

    release();
    await vi.advanceTimersByTimeAsync(150);
    expect(scan).toHaveBeenCalledTimes(2);
    expect(changes).toEqual([['a.ts'], ['b.ts']]);
    watcher.close();
  });

  it('ignores events from the output directory and ignored paths (no regeneration loop)', async () => {
    const kernel = createMockKernel();
    const config: CodemapConfig = {
      root: '/proj',
      output: '/proj/out-dir',
      format: 'compact',
      ignore: ['generated'],
    };
    const watcher = createFileWatcher(kernel, config, 100);

    for (const f of [
      'out-dir/map.txt',
      'out-dir',
      'node_modules/x/index.js',
      '.git/index',
      'generated/a.ts',
      'src/generated/b.ts',
    ]) {
      watchCallback!('change', f);
    }
    await vi.advanceTimersByTimeAsync(150);
    expect(kernel.scan).not.toHaveBeenCalled();

    watchCallback!('change', 'src\\real.ts');
    await vi.advanceTimersByTimeAsync(150);
    expect(kernel.scan).toHaveBeenCalledTimes(1);
    watcher.close();
  });

  it('does not rescan after close()', async () => {
    let release!: () => void;
    const scan = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            release = () => r(createMockResult());
          })
      )
      .mockResolvedValue(createMockResult());
    const kernel = createMockKernel({ scan });
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    watchCallback!('change', 'a.ts');
    await vi.advanceTimersByTimeAsync(150);
    watchCallback!('change', 'b.ts');
    watcher.close();
    release();
    await vi.advanceTimersByTimeAsync(500);
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('close should clear all listeners and timers', () => {
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const changeListener = vi.fn();
    const errorListener = vi.fn();
    watcher.on('change', changeListener);
    watcher.on('error', errorListener);

    watcher.close();

    // After close, no further events should fire
    // This mainly tests that close() doesn't throw
    expect(() => watcher.close()).not.toThrow();
  });

  it('reports errors thrown by error listeners to console.error', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const scanError = new Error('Scan failed');
    const kernel = createMockKernel({
      scan: vi.fn().mockRejectedValue(scanError),
    });
    const watcher = createFileWatcher(kernel, mockConfig, 100);

    const listenerError = new Error('Error listener threw');
    const throwingErrorListener = vi.fn().mockImplementation(() => {
      throw listenerError;
    });
    watcher.on('error', throwingErrorListener);

    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }

    // Should not throw even though error listener throws
    await vi.advanceTimersByTimeAsync(150);

    expect(throwingErrorListener).toHaveBeenCalledWith(scanError);
    expect(consoleError).toHaveBeenCalledWith(
      "[@oxog/codemap] watcher 'error' listener failed:",
      listenerError
    );
    consoleError.mockRestore();
    watcher.close();
  });

  it('reports errors to console.error when no error listener is registered', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const writeError = new Error('cannot write map');
    watcher.on('change', () => {
      throw writeError;
    });

    if (watchCallback) {
      watchCallback('change', 'test.ts');
    }
    await vi.advanceTimersByTimeAsync(150);

    expect(consoleError).toHaveBeenCalledWith('[@oxog/codemap] watcher error:', writeError);
    consoleError.mockRestore();
    watcher.close();
  });

  it('should handle watch() throwing by deferring error notification', async () => {
    // Override watch mock to throw
    const { watch: watchFn } = await import('node:fs');
    (watchFn as any).mockImplementationOnce(() => {
      throw new Error('Watch failed');
    });

    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const errorListener = vi.fn();
    watcher.on('error', errorListener);

    // The error is deferred via setTimeout(0)
    await vi.advanceTimersByTimeAsync(1);

    expect(errorListener).toHaveBeenCalledTimes(1);
    expect(errorListener).toHaveBeenCalledWith(expect.any(Error));
    expect(errorListener.mock.calls[0]![0].message).toBe('Watch failed');
    watcher.close();
  });

  it('should handle watch() throwing with non-Error value', async () => {
    const { watch: watchFn } = await import('node:fs');
    (watchFn as any).mockImplementationOnce(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- a non-Error throwable is the case under test
      throw 'string error from watch';
    });

    const kernel = createMockKernel();
    const watcher = createFileWatcher(kernel, mockConfig, 100);
    const errorListener = vi.fn();
    watcher.on('error', errorListener);

    await vi.advanceTimersByTimeAsync(1);

    expect(errorListener).toHaveBeenCalledTimes(1);
    const err = errorListener.mock.calls[0]![0];
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('string error from watch');
    watcher.close();
  });

  describe('watch.polling (0.3.1: the option was ignored)', () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'codemap-poll-'));
      writeFileSync(join(dir, 'a.ts'), 'export const a = 1;\n');
      writeFileSync(join(dir, 'b.ts'), 'export const b = 1;\n');
    });
    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    function pollingConfig(watch: CodemapConfig['watch']): CodemapConfig {
      return { root: dir, output: join(dir, '.codemap'), format: 'compact', watch };
    }

    it('polls source files at watch.interval instead of using fs.watch', async () => {
      const { watch: watchFn } = await import('node:fs');
      const callsBefore = vi.mocked(watchFn).mock.calls.length;
      const kernel = createMockKernel({
        customExtensions: vi.fn().mockReturnValue({ '.lua': 'lua' }),
      });
      const watcher = createFileWatcher(
        kernel,
        pollingConfig({ polling: true, interval: 200 }),
        10
      );
      const listener = vi.fn();
      watcher.on('change', listener);
      expect(vi.mocked(watchFn).mock.calls.length).toBe(callsBefore);

      writeFileSync(join(dir, 'a.ts'), 'export const a = 2; // changed\n');
      rmSync(join(dir, 'b.ts'));
      writeFileSync(join(dir, 'c.lua'), 'x\n'); // custom parser extension
      writeFileSync(join(dir, 'notes.txt'), 'not a source file\n');
      await vi.advanceTimersByTimeAsync(150);
      expect(kernel.scan).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(100); // poll at 200 ms + 10 ms debounce
      expect(kernel.scan).toHaveBeenCalledTimes(1);
      expect([...listener.mock.calls[0]![0].changedFiles].sort()).toEqual([
        'a.ts',
        'b.ts',
        'c.lua',
      ]);

      // Nothing changed since the last poll: no rescan
      await vi.advanceTimersByTimeAsync(1000);
      expect(kernel.scan).toHaveBeenCalledTimes(1);

      watcher.close();
      writeFileSync(join(dir, 'a.ts'), 'export const a = 3; // after close\n');
      await vi.advanceTimersByTimeAsync(1000);
      expect(kernel.scan).toHaveBeenCalledTimes(1);
    });

    it('skips a file that disappears between the walk and the stat', async () => {
      const fs = await import('node:fs');
      vi.mocked(fs.statSync).mockImplementationOnce(() => {
        throw new Error('ENOENT');
      });
      const kernel = createMockKernel({ customExtensions: vi.fn().mockReturnValue({}) });
      const watcher = createFileWatcher(
        kernel,
        pollingConfig({ polling: true, interval: 100 }),
        10
      );
      const listener = vi.fn();
      watcher.on('change', listener);
      // a.ts was missing from the first snapshot, so the next poll reports it
      await vi.advanceTimersByTimeAsync(150);
      expect(listener.mock.calls[0]![0].changedFiles).toEqual(['a.ts']);
      watcher.close();
    });

    it('defaults the polling interval to DEFAULT_POLL_INTERVAL', async () => {
      const kernel = createMockKernel({ customExtensions: vi.fn().mockReturnValue({}) });
      const watcher = createFileWatcher(kernel, pollingConfig({ polling: true }), 10);
      writeFileSync(join(dir, 'a.ts'), 'export const a = 2; // changed\n');
      await vi.advanceTimersByTimeAsync(DEFAULT_POLL_INTERVAL - 100);
      expect(kernel.scan).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(kernel.scan).toHaveBeenCalledTimes(1);
      watcher.close();
    });
  });
});

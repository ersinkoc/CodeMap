/**
 * File system watcher using Node.js native fs.watch.
 *
 * Watches for file changes and triggers automatic map regeneration
 * with configurable debounce.
 * @module
 */

import { watch, type FSWatcher } from 'node:fs';
import { relative } from 'node:path';
import { shouldIgnore, DEFAULT_IGNORE_PATTERNS } from './utils/glob-matcher.js';
import { readIgnorePatterns } from './scanner.js';
import type {
  CodemapConfig,
  CodemapWatcher,
  WatchEvent,
} from './types.js';
import type { Kernel } from './kernel.js';

type WatchChangeListener = (event: WatchEvent) => void;
type WatchErrorListener = (error: Error) => void;

/**
 * Create a file system watcher that auto-regenerates the codemap on changes.
 *
 * @param kernel - Configured kernel instance
 * @param config - Codemap configuration
 * @param debounceMs - Debounce interval in milliseconds
 * @returns Watcher instance with event handling
 *
 * @example
 * ```typescript
 * const watcher = createFileWatcher(kernel, config, 300);
 * watcher.on('change', (event) => {
 *   console.log(`Map updated: ${event.changedFiles.length} files changed`);
 * });
 * watcher.on('error', console.error);
 * watcher.close();
 * ```
 */
export function createFileWatcher(
  kernel: Kernel,
  config: CodemapConfig,
  debounceMs: number = 300,
): CodemapWatcher {
  const changeListeners: Set<WatchChangeListener> = new Set();
  const errorListeners: Set<WatchErrorListener> = new Set();
  const watchers: FSWatcher[] = [];
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const changedFiles: Set<string> = new Set();
  let isScanning = false;
  let closed = false;

  // Events for ignored paths (node_modules, .git, …) and for the output
  // directory are dropped: writing the map into a watched root must not
  // trigger another regeneration.
  const ignorePatterns = [
    ...DEFAULT_IGNORE_PATTERNS,
    ...readIgnorePatterns(config.root),
    ...(config.ignore ?? []),
  ];
  const outputRel = relative(config.root, config.output).replace(/\\/g, '/');
  const outputInsideRoot = outputRel !== '' && !outputRel.startsWith('..') && !/^[A-Za-z]:|^\//.test(outputRel);

  function isRelevant(filename: string): boolean {
    const rel = filename.replace(/\\/g, '/');
    if (outputInsideRoot && (rel === outputRel || rel.startsWith(outputRel + '/'))) {
      return false;
    }
    const parts = rel.split('/');
    for (let i = 1; i <= parts.length; i++) {
      if (shouldIgnore(parts.slice(0, i).join('/'), ignorePatterns)) return false;
    }
    return true;
  }

  function emitError(err: unknown): void {
    const error = err instanceof Error ? err : new Error(String(err));
    for (const listener of errorListeners) {
      try {
        listener(error);
      } catch {
        // An error listener must not break the watcher loop
      }
    }
  }

  async function handleChange(): Promise<void> {
    if (isScanning || closed) return;
    isScanning = true;

    try {
      const files = [...changedFiles];
      changedFiles.clear();

      const result = await kernel.scan();

      const event: WatchEvent = {
        changedFiles: files,
        map: result,
        timestamp: new Date().toISOString(),
      };

      for (const listener of changeListeners) {
        try {
          listener(event);
        } catch (err) {
          // A failing change listener (e.g. cannot write the map) is reported
          // to error listeners instead of disappearing.
          emitError(err);
        }
      }
    } catch (err) {
      emitError(err);
    } finally {
      isScanning = false;
      // Changes that arrived while scanning were queued; rescan for them
      // instead of silently dropping them.
      if (changedFiles.size > 0 && !closed) {
        scheduleTimer();
      }
    }
  }

  function scheduleTimer(): void {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void handleChange();
    }, debounceMs);
  }

  function scheduleRegen(filename: string): void {
    if (!isRelevant(filename)) return;
    changedFiles.add(filename.replace(/\\/g, '/'));
    if (isScanning) return; // picked up when the running scan finishes
    scheduleTimer();
  }

  // Start watching
  try {
    const fsWatcher = watch(
      config.root,
      { recursive: true },
      (_eventType, filename) => {
        if (filename) {
          scheduleRegen(filename);
        }
      },
    );

    fsWatcher.on('error', (err) => {
      for (const listener of errorListeners) {
        listener(err);
      }
    });

    watchers.push(fsWatcher);
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    // Defer error notification
    setTimeout(() => {
      for (const listener of errorListeners) {
        listener(error);
      }
    }, 0);
  }

  const watcher: CodemapWatcher = {
    on(event: 'change' | 'error', listener: unknown): void {
      if (event === 'change') {
        changeListeners.add(listener as WatchChangeListener);
      } else if (event === 'error') {
        errorListeners.add(listener as WatchErrorListener);
      }
    },
    close(): void {
      closed = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      for (const w of watchers) {
        w.close();
      }
      watchers.length = 0;
      changeListeners.clear();
      errorListeners.clear();
    },
  };

  return watcher;
}

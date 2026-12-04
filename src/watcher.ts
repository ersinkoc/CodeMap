/**
 * File system watcher using Node.js native fs.watch, or polling when
 * `watch.polling` is set in the configuration.
 *
 * Watches for file changes and triggers automatic map regeneration
 * with configurable debounce.
 * @module
 */

import { watch, statSync, type FSWatcher } from 'node:fs';
import { relative } from 'node:path';
import { shouldIgnore, DEFAULT_IGNORE_PATTERNS } from './utils/glob-matcher.js';
import { readIgnorePatterns, walkSourceFiles } from './scanner.js';
import type { CodemapConfig, CodemapWatcher, WatchEvent } from './types.js';
import type { Kernel } from './kernel.js';

/** Polling interval used when `watch.polling` is set without `watch.interval`. */
export const DEFAULT_POLL_INTERVAL = 1000;

type WatchChangeListener = (event: WatchEvent) => void;
type WatchErrorListener = (error: Error) => void;

/**
 * Create a file system watcher that auto-regenerates the codemap on changes.
 *
 * Uses recursive `fs.watch` by default. With `config.watch.polling` the
 * source files under the root are stat-ed every `config.watch.interval`
 * milliseconds (default {@link DEFAULT_POLL_INTERVAL}) instead — for network
 * drives, containers and other file systems where `fs.watch` misses events.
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
  debounceMs: number = 300
): CodemapWatcher {
  const changeListeners: Set<WatchChangeListener> = new Set();
  const errorListeners: Set<WatchErrorListener> = new Set();
  const watchers: FSWatcher[] = [];
  let pollTimer: ReturnType<typeof setInterval> | null = null;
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
  const outputInsideRoot =
    outputRel !== '' && !outputRel.startsWith('..') && !/^[A-Za-z]:|^\//.test(outputRel);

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
    if (errorListeners.size === 0) {
      // Nobody listens on 'error': report instead of losing the failure
      console.error('[@oxog/codemap] watcher error:', error);
      return;
    }
    for (const listener of errorListeners) {
      try {
        const result: unknown = listener(error);
        // A failing error listener must not break the watcher loop nor be
        // reported back into the error listeners
        if (result instanceof Promise) result.catch(reportListenerError);
      } catch (listenerErr) {
        reportListenerError(listenerErr);
      }
    }
  }

  function reportListenerError(err: unknown): void {
    console.error("[@oxog/codemap] watcher 'error' listener failed:", err);
  }

  async function handleChange(): Promise<void> {
    /* v8 ignore next -- defensive: the timer is never armed while scanning and close() clears it */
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
          const result: unknown = listener(event);
          // An async listener that rejects is reported like one that throws
          if (result instanceof Promise) result.catch(emitError);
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

  const watchOptions = typeof config.watch === 'object' ? config.watch : undefined;

  /** Source files under the root (same rules as a scan) → `mtime:size`. */
  function snapshot(): Map<string, string> {
    const files = walkSourceFiles(config.root, {
      ignorePatterns: [...readIgnorePatterns(config.root), ...(config.ignore ?? [])],
      languages: config.languages as string[] | undefined,
      extraExtensions: kernel.customExtensions(),
    });
    const result = new Map<string, string>();
    for (const file of files) {
      try {
        const st = statSync(file.absolutePath);
        result.set(file.relativePath, `${st.mtimeMs}:${st.size}`);
      } catch {
        // Deleted between the walk and the stat: reported as removed next poll
      }
    }
    return result;
  }

  // Start watching
  if (watchOptions?.polling) {
    const interval =
      watchOptions.interval !== undefined && watchOptions.interval > 0
        ? watchOptions.interval
        : DEFAULT_POLL_INTERVAL;
    let previous = snapshot();
    // snapshot() does not throw: unreadable directories and files are skipped.
    pollTimer = setInterval(() => {
      const current = snapshot();
      for (const [file, signature] of current) {
        if (previous.get(file) !== signature) scheduleRegen(file);
      }
      for (const file of previous.keys()) {
        if (!current.has(file)) scheduleRegen(file);
      }
      previous = current;
    }, interval);
  } else {
    try {
      const fsWatcher = watch(config.root, { recursive: true }, (_eventType, filename) => {
        if (filename) {
          scheduleRegen(filename);
        }
      });

      fsWatcher.on('error', emitError);

      watchers.push(fsWatcher);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      // Defer error notification
      setTimeout(() => emitError(error), 0);
    }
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
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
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

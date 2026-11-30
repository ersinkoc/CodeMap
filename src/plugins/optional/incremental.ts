/**
 * Incremental scanning plugin.
 *
 * Incremental scanning is performed by the kernel when `config.incremental`
 * is true: each file's content hash and parse result are stored in
 * `<output>/cache.json`, and files whose content has not changed since the
 * previous scan are not re-parsed. The resulting map is identical to a full
 * scan; `stats.incremental` and `stats.changedFiles` report the reuse.
 * @module
 */

import type { CodemapPlugin } from '../../types.js';

/**
 * Create the incremental scanning plugin (marks the feature as enabled).
 */
export function createIncrementalPlugin(): CodemapPlugin {
  return {
    name: 'incremental',
    version: '1.0.0',
    install() {
      // Incremental logic is applied by the kernel during scanning
    },
  };
}

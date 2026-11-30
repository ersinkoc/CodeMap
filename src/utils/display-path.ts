/**
 * Display helpers for paths written into generated maps.
 * @module
 */

import { isAbsolute, relative, sep } from 'node:path';

/**
 * Render a scan root for a map header.
 *
 * Roots inside the current working directory are shown relative to it
 * (`./src`), so committed maps neither leak machine-specific absolute paths
 * nor change between checkouts. Other roots are returned unchanged.
 *
 * @param root - Scan root (usually absolute)
 * @param cwd - Directory to relativize against (default: process.cwd())
 * @returns Root as displayed in headers
 */
export function displayRoot(root: string, cwd: string = process.cwd()): string {
  if (!isAbsolute(root)) return root;
  const rel = relative(cwd, root);
  if (rel === '') return '.';
  if (rel.startsWith('..') || isAbsolute(rel)) return root;
  return './' + rel.split(sep).join('/');
}

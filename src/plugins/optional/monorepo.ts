/**
 * Monorepo workspace detection plugin.
 *
 * Detects pnpm, yarn, npm, and turborepo workspace configurations.
 * @module
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { CodemapPlugin, FileAnalysis, ScanResult } from '../../types.js';

/**
 * Detect workspace paths from monorepo configuration.
 *
 * @param rootDir - Project root directory
 * @returns Array of workspace directory paths, or empty array
 */
export function detectWorkspaces(rootDir: string): string[] {
  // Try pnpm-workspace.yaml
  const pnpmPath = join(rootDir, 'pnpm-workspace.yaml');
  if (existsSync(pnpmPath)) {
    const content = readFileSync(pnpmPath, 'utf-8');
    return parsePnpmWorkspaces(content, rootDir);
  }

  // Try package.json workspaces
  const pkgPath = join(rootDir, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as Record<string, unknown>;
      const workspaces = pkg['workspaces'];

      if (Array.isArray(workspaces)) {
        return resolveGlobWorkspaces(workspaces as string[], rootDir);
      }

      if (workspaces && typeof workspaces === 'object') {
        const wsObj = workspaces as Record<string, unknown>;
        const packages = wsObj['packages'];
        if (Array.isArray(packages)) {
          return resolveGlobWorkspaces(packages as string[], rootDir);
        }
      }
    } catch {
      // Skip
    }
  }

  return [];
}

/**
 * Parse pnpm-workspace.yaml content for workspace packages.
 */
function parsePnpmWorkspaces(content: string, rootDir: string): string[] {
  const patterns: string[] = [];

  // Simple YAML parsing for packages list
  const lines = content.split('\n');
  let inPackages = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === 'packages:') {
      inPackages = true;
      continue;
    }

    if (inPackages) {
      if (trimmed.startsWith('- ')) {
        const pattern = trimmed.slice(2).replace(/['"]/g, '').trim();
        patterns.push(pattern);
      } else if (!trimmed.startsWith('#') && trimmed !== '') {
        // End of packages section
        break;
      }
    }
  }

  return resolveGlobWorkspaces(patterns, rootDir);
}

/**
 * Resolve glob-based workspace patterns to actual directories.
 */
function resolveGlobWorkspaces(patterns: string[], rootDir: string): string[] {
  const workspaces: string[] = [];

  for (const pattern of patterns) {
    // Handle simple patterns like 'packages/*' or 'apps/*'
    const hasGlob = pattern.includes('*');
    const cleanPattern = pattern.replace(/\/\*$/, '').replace(/\*$/, '');

    if (cleanPattern && !cleanPattern.includes('*') && !hasGlob) {
      // Direct path (no glob in original pattern)
      const fullPath = join(rootDir, cleanPattern);
      if (existsSync(fullPath)) {
        workspaces.push(cleanPattern);
      }
    } else {
      // Glob pattern - resolve parent directory
      const parentDir = cleanPattern || '.';
      const parentPath = join(rootDir, parentDir);

      if (existsSync(parentPath)) {
        try {
          const entries = readdirSync(parentPath);
          for (const entry of entries) {
            const entryPath = join(parentPath, entry);
            try {
              if (statSync(entryPath).isDirectory()) {
                const pkgJsonPath = join(entryPath, 'package.json');
                if (existsSync(pkgJsonPath)) {
                  workspaces.push(join(parentDir, entry).replace(/\\/g, '/'));
                }
              }
            } catch {
              continue;
            }
          }
        } catch {
          // Skip
        }
      }
    }
  }

  return workspaces;
}

function normalizeWorkspacePath(w: string): string {
  return w.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

/**
 * Split a scan result into per-workspace results.
 *
 * Every file under a workspace directory is assigned to that workspace; paths
 * inside each workspace result are relative to the workspace directory.
 *
 * @param result - Scan result whose root contains the workspace configuration
 * @param workspaces - Workspace directories relative to `result.root`
 * @returns Map of workspace path to its own scan result
 */
export function splitWorkspaces(
  result: ScanResult,
  workspaces: readonly string[]
): Record<string, ScanResult> {
  const out: Record<string, ScanResult> = {};
  // Longest prefix first so nested workspaces win over their parents.
  const sorted = [...workspaces]
    .map(normalizeWorkspacePath)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  const buckets = new Map<string, FileAnalysis[]>();
  for (const ws of sorted) buckets.set(ws, []);

  for (const file of result.files) {
    const ws = sorted.find((w) => file.path.startsWith(w + '/'));
    if (ws) {
      buckets.get(ws)!.push({ ...file, path: file.path.slice(ws.length + 1) });
    }
  }

  for (const ws of [...workspaces].map(normalizeWorkspacePath)) {
    const files = buckets.get(ws);
    if (!files) continue;
    const dependencyGraph: Record<string, string[]> = Object.create(null) as Record<
      string,
      string[]
    >;
    const externalDeps: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
    const languageBreakdown: Record<string, number> = {};
    let totalLoc = 0;
    let totalTokens = 0;
    for (const f of files) {
      totalLoc += f.loc;
      totalTokens += f.estimatedTokens;
      languageBreakdown[f.language] = (languageBreakdown[f.language] ?? 0) + 1;
      for (const imp of f.imports) {
        if (imp.kind === 'internal') {
          (dependencyGraph[f.path] ??= []).push(imp.from);
        } else {
          const list = (externalDeps[imp.from] ??= []);
          for (const n of imp.names) if (!list.includes(n)) list.push(n);
        }
      }
    }
    out[ws] = {
      root: join(result.root, ws),
      timestamp: result.timestamp,
      files,
      dependencyGraph,
      externalDeps,
      stats: {
        fileCount: files.length,
        totalLoc,
        totalTokens,
        languageBreakdown,
        scanDurationMs: 0,
        incremental: result.stats.incremental,
      },
    };
  }

  return out;
}

/**
 * Create the monorepo plugin.
 *
 * Detects workspaces (pnpm-workspace.yaml or package.json `workspaces`) in the
 * scan root and attaches per-workspace results as `result.workspaces`.
 * Scan the monorepo root (e.g. `codemap . --monorepo`) for detection to work.
 */
export function createMonorepoPlugin(): CodemapPlugin {
  return {
    name: 'monorepo',
    version: '1.0.0',
    install() {
      // Workspace detection runs after the scan
    },
    // eslint-disable-next-line @typescript-eslint/require-await -- plugin hooks keep returning a Promise
    async onScanComplete(result: ScanResult) {
      const workspaces = detectWorkspaces(result.root);
      if (workspaces.length > 0) {
        (result as { workspaces?: Record<string, ScanResult> }).workspaces = splitWorkspaces(
          result,
          workspaces
        );
      }
    },
  };
}

import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8')
) as {
  version: string;
};

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/plugins/index.ts'],
    format: ['cjs', 'esm'],
    dts: true,
    // The two entries each bundle their own copy of the parsers; nothing
    // stateful or class-based crosses between them (plugins are plain
    // objects), so no shared chunk is needed.
    splitting: false,
    sourcemap: true,
    clean: true,
    treeshake: true,
    minify: false,
  },
  {
    entry: ['src/cli.ts'],
    format: ['esm'],
    banner: { js: '#!/usr/bin/env node' },
    define: { __CODEMAP_VERSION__: JSON.stringify(version) },
    splitting: false,
    sourcemap: true,
    treeshake: true,
    minify: false,
  },
]);

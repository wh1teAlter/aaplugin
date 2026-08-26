import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Claude Code 单测让公开主包与私有 Core 共享同一源码品牌实例。 */
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@aaplugin\/kit\/sdk$/,
        replacement: fileURLToPath(new URL('../../aaplugin/src/sdk.ts', import.meta.url)),
      },
      {
        find: /^@aaplugin\/kit$/,
        replacement: fileURLToPath(new URL('../../aaplugin/src/index.ts', import.meta.url)),
      },
      {
        find: /^@aaplugin\/core$/,
        replacement: fileURLToPath(new URL('../../core/src/index.ts', import.meta.url)),
      },
    ],
  },
});

import tailwindcss from '@tailwindcss/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'

import { packageAliasPlugin } from '../package-alias.ts'

/**
 * 创建 Print Studio 及其宿主应用共用的 Vite 配置。
 *
 * @param declarationFiles - 是否生成自动导入和组件声明文件。
 * @returns 可合并的 Vite 配置。
 * @example
 * ```ts
 * mergeConfig(createSharedConfig(), appConfig)
 * ```
 */
export function createSharedConfig(declarationFiles = false) {
  return defineConfig({
    oxc: { jsx: { importSource: 'vue', runtime: 'automatic' } },
    plugins: [
      packageAliasPlugin(),
      vue(),
      tailwindcss(),
      AutoImport({
        dts: declarationFiles,
        resolvers: [TDesignResolver({ library: 'vue-next' })],
      }),
      Components({
        dirs: [
          fileURLToPath(
            new URL(
              '../../packages/print-studio/src/components',
              import.meta.url,
            ),
          ),
        ],
        dts: declarationFiles,
        resolvers: [TDesignResolver({ library: 'vue-next' })],
      }),
    ],
    resolve: { tsconfigPaths: true },
    worker: { format: 'es' },
  })
}

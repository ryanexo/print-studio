import type { BuildOptions, LibraryOptions } from 'vite'
import type { PluginOptions } from 'vite-plugin-dts'

import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

const errorDiagnostic = 1
const libraryOutputs = [
  { dir: 'es', extension: 'js', format: 'es' },
] as const

type LibraryConfigOptions = {
  declarations?: Pick<
    PluginOptions,
    'copyDtsFiles' | 'exclude' | 'include' | 'processor'
  >
  external?: NonNullable<BuildOptions['rolldownOptions']>['external']
  library: Pick<LibraryOptions, 'cssFileName' | 'entry'>
}

/**
 * 创建 ESM 库构建配置，并将类型声明错误作为构建失败处理。
 *
 * @param options - 库入口、外部依赖及声明生成选项。
 * @returns 可与包专用插件合并的 Vite 配置。
 * @example
 * ```ts
 * createLibraryConfig({ library: { entry: 'src/index.ts' }, external: ['ws'] })
 * ```
 */
export function createLibraryConfig({
  declarations,
  external,
  library,
}: LibraryConfigOptions) {
  return defineConfig({
    build: {
      lib: library,
      rolldownOptions: {
        ...(external ? { external } : {}),
        output: libraryOutputs.map(({ dir, extension, format }) => {
          return {
            chunkFileNames: `${dir}/[name]-[hash].${extension}`,
            entryFileNames: `${dir}/[name].${extension}`,
            format,
          }
        }),
      },
    },
    plugins: [
      dts({
        afterDiagnostic(diagnostics) {
          if (
            diagnostics.some(
              (diagnostic) => diagnostic.category === errorDiagnostic,
            )
          ) {
            throw new Error('Library declaration generation failed')
          }
        },
        entryRoot: 'src',
        outDirs: libraryOutputs.map(({ dir }) => {
          return { dir: `dist/${dir}` }
        }),
        tsconfigPath: './tsconfig.json',
        ...declarations,
      }),
    ],
  })
}

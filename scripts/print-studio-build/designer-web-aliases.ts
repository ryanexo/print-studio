import { fileURLToPath } from 'node:url'

/**
 * 创建设计器网页构建所需的包和本地资源别名。
 *
 * @param sourceMode - 是否将公共包指向工作区源码。
 * @returns Vite 解析别名列表。
 * @example
 * ```ts
 * defineConfig({ resolve: { alias: designerWebAliases(true) } })
 * ```
 */
export function designerWebAliases(sourceMode: boolean) {
  return [
    ...(sourceMode
      ? [
          {
            find: /^@printstack\/print-protocol\/web$/,
            replacement: fileURLToPath(
              new URL(
                '../../packages/print-protocol/src/web.ts',
                import.meta.url,
              ),
            ),
          },
          {
            find: /^@printstack\/print-studio\/client$/,
            replacement: fileURLToPath(
              new URL(
                '../../packages/print-studio/src/client.ts',
                import.meta.url,
              ),
            ),
          },
          {
            find: /^@printstack\/print-studio\/core$/,
            replacement: fileURLToPath(
              new URL(
                '../../packages/print-studio/src/core/index.ts',
                import.meta.url,
              ),
            ),
          },
          {
            find: /^@printstack\/print-studio$/,
            replacement: fileURLToPath(
              new URL(
                '../../packages/print-studio/src/index.ts',
                import.meta.url,
              ),
            ),
          },
        ]
      : []),
    {
      find: '/@saas',
      replacement: fileURLToPath(
        new URL('../../packages/saas/src', import.meta.url),
      ),
    },
    {
      find: '/@sdk',
      replacement: fileURLToPath(
        new URL('../../packages/print-studio/src', import.meta.url),
      ),
    },
    {
      find: '/dist/lib',
      replacement: fileURLToPath(
        new URL('../../packages/print-studio/dist', import.meta.url),
      ),
    },
  ]
}

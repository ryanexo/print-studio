import type { PreviewDialogOptions } from '@/designer-types'

import type { ThemeMode } from './stores/types'

import { createDesignerFrame } from './frame/host'

/** 将已排版 HTML 挂载为只读预览所需的宿主接口。 */
export interface AttachPrintPreviewOptions {
  /** 承载预览窗口的容器。 */
  container: HTMLElement
  /** 预览弹窗的尺寸和交互设置。 */
  dialog?: PreviewDialogOptions
  /** 加载完整的已排版 HTML。宿主负责限制外部资源，卸载预览会取消加载。 */
  load: (signal: AbortSignal) => Promise<string>
  /** 显示在弹窗标题中的文档名称。 */
  name: string
  /** 用户关闭弹窗时通知宿主调用卸载函数。 */
  onClose: () => void
  /** 接收加载、渲染和预览窗口的运行时错误。 */
  onError: (error: unknown) => void
  /** 预览界面的主题，默认使用深色。 */
  themeMode?: ThemeMode
}

/**
 * 独立挂载已排版 HTML 的只读打印预览。
 *
 * @param options - 容器、HTML 加载器和宿主回调。
 * @returns 取消当前加载并卸载预览的函数。
 * @throws 无法初始化预览窗口时抛出错误。
 * @example
 * ```ts
 * const dispose = attachPrintPreview({
 *   container,
 *   name: '文档预览',
 *   load: loadPrintHtml,
 *   onClose: () => dispose(),
 *   onError: console.error,
 * })
 * ```
 */
export function attachPrintPreview(
  options: AttachPrintPreviewOptions,
): () => void {
  return createDesignerFrame(options.container, {
    onDispose: () => {},
    onError: options.onError,
    preview: {
      dialog: options.dialog,
      source: {
        capture: options.onError,
        close: options.onClose,
        name: options.name,
        async render(_, { signal }) {
          const html = await options.load(signal)
          return {
            html,
            warnings: [],
          }
        },
        request: {},
        revision: 0,
        showPrintData: false,
      },
      themeMode: options.themeMode,
    },
  })
}

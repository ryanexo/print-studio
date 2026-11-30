import type { PreviewDialogOptions } from '@/designer-types'

import type { ThemeMode } from './stores/types'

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
  /** 接收挂载失败（`mount`）或预览运行时错误（`preview`）。 */
  onError: (error: unknown, phase: 'mount' | 'preview') => void
  /** 预览界面的主题，默认使用深色。 */
  themeMode?: ThemeMode
}

/**
 * 独立挂载已排版 HTML 的只读打印预览。
 *
 * @param options - 容器、HTML 加载器和宿主回调。
 * @returns 取消挂载或当前加载并卸载预览的函数。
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
  let disposed = false
  let disposeFrame: (() => void) | undefined

  function reportPreviewError(error: unknown): void {
    options.onError(error, 'preview')
  }

  async function mount(): Promise<void> {
    try {
      const { createDesignerFrame } = await import('./frame/host')
      if (disposed) {
        return
      }
      const release = createDesignerFrame(options.container, {
        onDispose: () => {},
        onError: reportPreviewError,
        preview: {
          dialog: options.dialog,
          source: {
            capture: reportPreviewError,
            close: options.onClose,
            name: options.name,
            async render(_, { signal }) {
              const html = await options.load(signal)
              return { html, warnings: [] }
            },
            request: {},
            revision: 0,
            showPrintData: false,
          },
          themeMode: options.themeMode,
        },
      })
      if (disposed) {
        release()
      } else {
        disposeFrame = release
      }
    } catch (error) {
      if (!disposed) {
        options.onError(error, 'mount')
      }
    }
  }

  void mount()
  return () => {
    disposed = true
    const release = disposeFrame
    disposeFrame = undefined
    release?.()
  }
}

import type { DesignerPreviewOptions } from '../designer-types'
import type { PreviewHandle } from '../runtime/browser-output'
import type {
  PrintPreviewSnapshot,
  PrintPreviewSource,
} from './components/dialogs/print-preview-source'
import type { EditorContext } from './context/editor-context'

import { prefixBem } from '../core/bem'
import { buildSampleInput } from '../core/data-source'
import { waitForPreviewPaint } from '../core/render/render-task'
import { runResourceTask } from '../core/render/resource-task'
import { mountPreviewLoading } from '../runtime/preview-loading'
import { getEditorViewClassPrefix } from './context/editor-view'

/**
 * 单独挂载打印预览：以传入的文档快照渲染预览视图，
 * 复用编辑器上下文的渲染与错误能力，不占用工作区的设计器视图或弹窗状态。
 *
 * @param source - 编辑器上下文，提供渲染配置、命令与错误运行时。
 * @param snapshot - 打印预览快照（文档与打印输入）。
 * @param options - 预览选项，见 {@link DesignerPreviewOptions}。
 * @returns 预览句柄；就绪后可经 `element` 取得 iframe，`close()` 关闭预览。
 * @throws 挂载失败、就绪前关闭或任务被中止时抛出错误。
 */
export function mountPrintPreview(
  source: EditorContext,
  snapshot: PrintPreviewSnapshot,
  options: DesignerPreviewOptions,
): Promise<PreviewHandle> {
  return runResourceTask(async (signal) => {
    const store = source.store()
    const classPrefix = getEditorViewClassPrefix(source) ?? source.classPrefix
    const container = options.container ?? document.body
    const host = container.ownerDocument.createElement('div')
    host.className = prefixBem('print-studio-preview', classPrefix)
    host.dataset.printStudioPreview = ''
    host.style.cssText = options.container
      ? 'width:100%;height:100%;position:relative'
      : 'position:fixed;inset:0;z-index:2147483647'
    let disposed = false
    let disposeFrame: (() => void) | undefined
    let element: HTMLIFrameElement | undefined
    let warnings: string[] = []
    let rejectReady: (error: unknown) => void = () => {}
    let handle: PreviewHandle | undefined

    /** 释放当前会话；托管句柄的关闭回调调用此入口。 */
    function disposePreview(): void {
      if (disposed) {
        return
      }
      disposed = true
      signal.removeEventListener('abort', close)
      rejectReady(
        signal.reason ??
          new DOMException('Preview closed before ready', 'AbortError'),
      )
      disposeFrame?.()
      host.remove()
    }

    /** 从窗口、对话框或取消信号关闭时，一并从输出运行时移除句柄。 */
    function close(): void {
      if (!disposed) {
        ;(handle ?? preview).close()
      }
    }

    const preview: PreviewHandle = {
      close: disposePreview,
      get element() {
        if (!element) {
          throw new Error('Preview is not ready')
        }
        return element
      },
      get warnings() {
        return warnings
      },
    }

    const previewSource: PrintPreviewSource = {
      capture(error) {
        return source.errors.capture(error, { source: 'preview.render' })
      },
      close,
      getSampleInput() {
        return buildSampleInput(snapshot.document)
      },
      get imageLoadTimeoutMs() {
        return store.config.data.rendering.imageLoadTimeoutMs
      },
      name: snapshot.document.name,
      print(target) {
        void source.commands.dispatch('preview.print', target)
      },
      render(input, execution) {
        return store.rendering.preview(snapshot.document, input, execution)
      },
      request: { previewInput: snapshot.input },
      revision: 0,
      showPrintData: options.designer?.showPrintData ?? false,
    }

    try {
      handle = source.output?.track(preview) ?? preview
      signal.addEventListener('abort', close, { once: true })
      signal.throwIfAborted()
      container.append(host)
      const removeLoading = mountPreviewLoading(host, close)
      const window = host.ownerDocument.defaultView
      if (window) {
        await waitForPreviewPaint(window, signal)
      }
      if (disposed) {
        throw new DOMException('Preview closed before ready', 'AbortError')
      }
      const { createDesignerFrame } = await import('./frame/host')
      signal.throwIfAborted()
      if (disposed) {
        throw new DOMException('Preview closed before ready', 'AbortError')
      }
      await new Promise<void>((resolve, reject) => {
        rejectReady = reject
        disposeFrame = createDesignerFrame(host, {
          classPrefix,
          onDispose: close,
          onError(error) {
            reject(error)
            void source.errors.capture(error, { source: 'preview.mount' })
          },
          onReady() {},
          preview: {
            dialog: options.designer?.dialog,
            onError: reject,
            onReady(frame, messages) {
              element = frame
              warnings = messages
              resolve()
            },
            source: previewSource,
            themeMode: options.designer?.themeMode ?? store.ui.themeMode,
            timeoutMs: options.timeoutMs,
          },
        })
        removeLoading()
      })
      signal.throwIfAborted()
      return handle
    } catch (error) {
      close()
      throw error
    } finally {
      signal.removeEventListener('abort', close)
    }
  }, options)
}

import { cloneDeep } from 'es-toolkit'

import type { EditorContext } from '@/designer/context/editor-context'
import type {
  BrowserOutputOptions,
  PreviewHandle,
} from '@/runtime/browser-output'

import { buildSampleInput } from '@/core/data-source'
import { runResourceTask } from '@/core/render/resource-task'
import { createRenderRuntime } from '@/parser/render-runtime'

import type {
  PrintPreviewSnapshot,
  PrintPreviewSource,
} from './components/dialogs/print-preview-source'

import { createDesignerFrame } from './frame/host'

/** 单独挂载打印预览：使用文档快照，不占用工作区的设计器视图或弹窗状态。 */
export function mountPrintPreview(
  source: EditorContext,
  snapshot: PrintPreviewSnapshot,
  options: BrowserOutputOptions = {},
): Promise<PreviewHandle> {
  return runResourceTask(async (signal) => {
    const store = source.store()
    const container = options.container ?? document.body
    const host = container.ownerDocument.createElement('div')
    host.className = 'print-studio-preview'
    host.style.cssText = options.container
      ? 'width:100%;height:100%;position:relative'
      : 'position:fixed;inset:0;z-index:2147483647'
    const rendering = cloneDeep(store.config.data.rendering)
    const runtime = createRenderRuntime({
      config: () => rendering,
      elements: source.elements,
      parsers: source.parsers,
      snapshot: cloneDeep,
    })
    let disposed = false
    let disposeFrame: (() => void) | undefined
    let element: HTMLIFrameElement | undefined
    let warnings: string[] = []
    let rejectReady: (error: unknown) => void = () => {}
    let handle: PreviewHandle | undefined

    function close(): void {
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
      runtime.dispose()
      host.remove()
    }

    const preview: PreviewHandle = {
      close,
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
      name: snapshot.document.name,
      print(target) {
        void source.commands.dispatch('preview.print', target)
      },
      render(input, execution) {
        return runtime.html(
          cloneDeep(snapshot.document),
          cloneDeep(input),
          undefined,
          execution,
        )
      },
      request: { previewInput: snapshot.input },
      revision: 0,
    }

    try {
      handle = source.output?.track(preview) ?? preview
      signal.addEventListener('abort', close, { once: true })
      signal.throwIfAborted()
      container.append(host)
      await new Promise<void>((resolve, reject) => {
        rejectReady = reject
        disposeFrame = createDesignerFrame(host, {
          onDispose: close,
          onError(error) {
            reject(error)
            void source.errors.capture(error, { source: 'preview.mount' })
          },
          onReady() {},
          preview: {
            onError: reject,
            onReady(frame, messages) {
              element = frame
              warnings = messages
              resolve()
            },
            source: previewSource,
            timeoutMs: options.timeoutMs,
          },
        })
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

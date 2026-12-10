import type { Ref } from 'vue'

import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'

import type { FrameResourceProgress } from '../../../core/render/frame'
import type { PagedPreview } from '../../../parser/preview-document'
import type { PagePreviewViewport } from '../../../runtime/page-preview'
import type { PrintPreviewSource } from './print-preview-source'

import { loadFrameHtml } from '../../../core/render/frame'
import { waitForPreviewPaint } from '../../../core/render/render-task'
import { loadPagePreview } from '../../../runtime/page-preview'

export interface PreviewPagesSession {
  source: PagedPreview
  viewport: PagePreviewViewport
}

export function usePreviewRenderer(options: {
  capture: (error: unknown) => unknown
  frame: Ref<HTMLIFrameElement | null>
  getImageLoadTimeoutMs?: () => number | undefined
  onReady?(frame: HTMLIFrameElement, warnings: string[]): void
  paintBeforeRender?: boolean
  render: PrintPreviewSource['render']
  timeoutMs?: number
}) {
  const loading = ref(false)
  const resourceProgress = ref<FrameResourceProgress | null>(null)
  const renderError = ref<null | { detail: string }>(null)
  const warnings = ref<string[]>([])
  const paged = shallowRef<PreviewPagesSession>()
  let version = 0
  let controller: AbortController | undefined

  function releasePages(): void {
    paged.value?.viewport.dispose()
    paged.value?.source.dispose()
    paged.value = undefined
  }

  function invalidate(): void {
    releasePages()
    version += 1
    controller?.abort()
    controller = undefined
    loading.value = false
    resourceProgress.value = null
  }

  async function renderPreview(input: Record<string, unknown>): Promise<void> {
    releasePages()
    controller?.abort()
    const token = new AbortController()
    controller = token
    const current = ++version
    loading.value = true
    resourceProgress.value = null
    renderError.value = null
    warnings.value = []
    let unreleased: PagedPreview | undefined
    /** 按需解析与帧内资源的告警共用会话状态，旧会话不能再写入。 */
    function onWarning(message: string): void {
      if (current === version && !warnings.value.includes(message)) {
        warnings.value.push(message)
      }
    }

    try {
      if (options.paintBeforeRender) {
        await waitForPreviewPaint(window, token.signal)
      }
      const result = await options.render(input, {
        onWarning,
        signal: token.signal,
        timeoutMs: options.timeoutMs,
      })
      unreleased = result.paged
      if (current !== version) {
        return
      }
      warnings.value = [...new Set([...result.warnings, ...warnings.value])]
      await nextTick()
      if (current === version && options.frame.value) {
        const loadOptions = {
          imageLoadTimeoutMs: options.getImageLoadTimeoutMs?.(),
          onProgress(progress: FrameResourceProgress) {
            if (current === version) {
              resourceProgress.value = progress
            }
          },
          onWarning,
          signal: token.signal,
          timeoutMs: options.timeoutMs,
        }
        if (result.paged) {
          const viewport = await loadPagePreview(
            options.frame.value,
            result.paged,
            {
              ...loadOptions,
              onError(error) {
                void options.capture(error)
              },
            },
          )
          if (current !== version) {
            viewport.dispose()
            return
          }
          paged.value = { source: result.paged, viewport }
          unreleased = undefined
        } else {
          await loadFrameHtml(options.frame.value, result.html, loadOptions)
        }
      }
      if (current === version) {
        loading.value = false
        if (options.frame.value) {
          options.onReady?.(options.frame.value, warnings.value)
        }
      }
    } catch (error) {
      if (current !== version) {
        return
      }
      loading.value = false
      renderError.value = {
        detail: error instanceof Error ? error.message : '',
      }
      await options.capture(error)
    } finally {
      unreleased?.dispose()
    }
  }

  onBeforeUnmount(invalidate)

  return {
    invalidate,
    loading,
    paged,
    renderError,
    renderPreview,
    resourceProgress,
    warnings,
  }
}

import type { Ref } from 'vue'

import { nextTick, onBeforeUnmount, ref } from 'vue'

import type { FrameResourceProgress } from '@/core/render/frame'
import type { RenderExecutionOptions } from '@/parser'

import { loadFrameHtml } from '@/core/render/frame'

export function usePreviewRenderer(options: {
  capture: (error: unknown) => unknown
  frame: Ref<HTMLIFrameElement | null>
  getImageLoadTimeoutMs?: () => number | undefined
  onReady?(frame: HTMLIFrameElement, warnings: string[]): void
  render: (
    input: Record<string, unknown>,
    execution?: RenderExecutionOptions,
  ) => Promise<{ html: string; warnings: string[] }>
  timeoutMs?: number
}) {
  const loading = ref(false)
  const resourceProgress = ref<FrameResourceProgress | null>(null)
  const renderError = ref<null | { detail: string }>(null)
  const warnings = ref<string[]>([])
  let version = 0
  let controller: AbortController | undefined

  function invalidate(): void {
    version += 1
    controller?.abort()
    controller = undefined
    loading.value = false
    resourceProgress.value = null
  }

  async function renderPreview(input: Record<string, unknown>): Promise<void> {
    controller?.abort()
    controller = new AbortController()
    const current = ++version
    loading.value = true
    resourceProgress.value = null
    renderError.value = null
    warnings.value = []
    try {
      const result = await options.render(input, {
        signal: controller.signal,
        timeoutMs: options.timeoutMs,
      })
      if (current !== version) {
        return
      }
      warnings.value = result.warnings
      await nextTick()
      if (current === version && options.frame.value) {
        await loadFrameHtml(options.frame.value, result.html, {
          imageLoadTimeoutMs: options.getImageLoadTimeoutMs?.(),
          onProgress(progress) {
            if (current === version) {
              resourceProgress.value = progress
            }
          },
          onWarning(message) {
            if (current === version) {
              warnings.value.push(message)
            }
          },
          signal: controller.signal,
          timeoutMs: options.timeoutMs,
        })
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
    }
  }

  onBeforeUnmount(invalidate)

  return {
    invalidate,
    loading,
    renderError,
    renderPreview,
    resourceProgress,
    warnings,
  }
}

import type { Ref } from 'vue'

import { nextTick, onBeforeUnmount, ref } from 'vue'

import type { RenderExecutionOptions } from '@/parser'

export function usePreviewRenderer(options: {
  capture: (error: unknown) => unknown
  frame: Ref<HTMLIFrameElement | null>
  render: (
    input: Record<string, unknown>,
    execution?: RenderExecutionOptions,
  ) => Promise<{ html: string; warnings: string[] }>
}) {
  const loading = ref(false)
  const renderError = ref<null | { detail: string }>(null)
  const warnings = ref<string[]>([])
  let version = 0
  let controller: AbortController | undefined

  function invalidate(): void {
    version += 1
    controller?.abort()
    controller = undefined
    loading.value = false
  }

  async function renderPreview(input: Record<string, unknown>): Promise<void> {
    controller?.abort()
    controller = new AbortController()
    const current = ++version
    loading.value = true
    renderError.value = null
    warnings.value = []
    try {
      const result = await options.render(input, {
        signal: controller.signal,
      })
      if (current !== version) {
        return
      }
      warnings.value = result.warnings
      loading.value = false
      await nextTick()
      if (current === version && options.frame.value) {
        options.frame.value.srcdoc = result.html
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

  return { invalidate, loading, renderError, renderPreview, warnings }
}

import { onBeforeUnmount, ref, watch } from 'vue'

import type { PrintPreviewSource } from './print-preview-source'

import { useJsonObjectInput } from '../../../composables/use-json-object-input'
import { usePreviewRenderer } from './use-preview-renderer'

export function usePrintPreview(
  source: PrintPreviewSource,
  options: {
    onError?(error: unknown): void
    onReady?(frame: HTMLIFrameElement, warnings: string[]): void
    timeoutMs?: number
  } = {},
) {
  const frameRef = ref<HTMLIFrameElement | null>(null)
  const dataPanelOpen = ref(false)
  const inputPending = ref(false)
  const input = useJsonObjectInput({
    objectRequired: 'designer.previewDialog.objectRequiredMessage',
    parseFailed: 'designer.previewDialog.jsonParseFailedMessage',
  })
  const renderer = usePreviewRenderer({
    capture(error) {
      options.onError?.(error)
      return source.capture(error)
    },
    frame: frameRef,
    getImageLoadTimeoutMs: () => source.imageLoadTimeoutMs,
    onReady: options.onReady,
    render: source.render,
    timeoutMs: options.timeoutMs,
  })
  let timer: ReturnType<typeof setTimeout> | undefined

  function clearPending(): void {
    clearTimeout(timer)
    inputPending.value = false
    renderer.invalidate()
  }

  function resetToSample(): void {
    input.reset(source.getSampleInput?.() ?? {})
  }

  function printFrame(): void {
    if (
      inputPending.value ||
      renderer.loading.value ||
      renderer.renderError.value ||
      input.errorKey.value
    ) {
      return
    }
    const target = frameRef.value?.contentWindow
    if (target) {
      source.print?.(target)
    }
  }

  function refreshPreview(): void {
    clearTimeout(timer)
    inputPending.value = false
    const parsed = input.parse()
    if (parsed) {
      void renderer.renderPreview(parsed)
    }
  }

  function formatInput(): void {
    const parsed = input.parse()
    if (parsed) {
      input.reset(parsed)
    }
  }

  watch(
    input.text,
    () => {
      clearTimeout(timer)
      renderer.invalidate()
      inputPending.value = true
      timer = setTimeout(() => {
        inputPending.value = false
        if (!source.request) {
          return
        }
        const parsed = input.parse()
        if (parsed) {
          void renderer.renderPreview(parsed)
        }
      }, 700)
    },
    { flush: 'sync' },
  )

  watch(
    () => source.request,
    (request) => {
      clearPending()
      if (!request) {
        return
      }
      input.reset(request.previewInput ?? source.getSampleInput?.() ?? {})
      clearTimeout(timer)
      inputPending.value = false
      dataPanelOpen.value = false
      const parsed = input.parse()
      if (parsed) {
        void renderer.renderPreview(parsed)
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(clearPending)

  return {
    dataPanelOpen,
    formatInput,
    frameRef,
    inputJson: input.text,
    inputPending,
    jsonErrorDetail: input.errorDetail,
    jsonErrorKey: input.errorKey,
    loading: renderer.loading,
    printFrame,
    refreshPreview,
    renderError: renderer.renderError,
    resetToSample,
    resourceProgress: renderer.resourceProgress,
    warnings: renderer.warnings,
  }
}

import { onBeforeUnmount, ref, watch } from 'vue'

import type { PrintPreviewSource } from './print-preview-source'

import { useJsonObjectInput } from '../../../composables/use-json-object-input'
import { createBrowserOutput } from '../../../runtime/browser-output'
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
    paintBeforeRender: true,
    render: source.render,
    timeoutMs: options.timeoutMs,
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  let initialInput: Record<string, unknown> | undefined
  let printController: AbortController | undefined
  const output = createBrowserOutput(() => source.imageLoadTimeoutMs)

  function clearPending(): void {
    clearTimeout(timer)
    inputPending.value = false
    renderer.invalidate()
    printController?.abort()
    printController = undefined
  }

  function resetToSample(): void {
    input.reset(source.getSampleInput?.() ?? {})
  }

  function printFrame(): void {
    if (
      inputPending.value ||
      renderer.loading.value ||
      renderer.renderError.value ||
      input.errorKey.value ||
      printController
    ) {
      return
    }
    const print = source.print
    const pages = renderer.paged.value?.source
    if (pages && print) {
      const job = new AbortController()
      printController = job
      void (async () => {
        try {
          const html = await pages.toHTML(job.signal)
          await output.print(
            html,
            { signal: job.signal, timeoutMs: options.timeoutMs },
            print,
          )
        } catch (error) {
          if (!job.signal.aborted) {
            await source.capture(error)
          }
        } finally {
          if (printController === job) {
            printController = undefined
          }
        }
      })()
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
    const parsed = initialInput ?? input.parse()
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
      const data = request.previewInput ?? source.getSampleInput?.() ?? {}
      initialInput = source.showPrintData === false ? data : undefined
      if (!initialInput) {
        input.reset(data)
      }
      clearTimeout(timer)
      inputPending.value = false
      dataPanelOpen.value = false
      const parsed = initialInput ?? input.parse()
      if (parsed) {
        void renderer.renderPreview(parsed)
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    clearPending()
    output.dispose()
  })

  return {
    dataPanelOpen,
    formatInput,
    frameRef,
    inputJson: input.text,
    inputPending,
    jsonErrorDetail: input.errorDetail,
    jsonErrorKey: input.errorKey,
    loading: renderer.loading,
    paged: renderer.paged,
    printFrame,
    refreshPreview,
    renderError: renderer.renderError,
    resetToSample,
    resourceProgress: renderer.resourceProgress,
    warnings: renderer.warnings,
  }
}

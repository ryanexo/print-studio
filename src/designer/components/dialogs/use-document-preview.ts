import { onBeforeUnmount, ref, watch } from 'vue'

import type { EditorContext } from '@/designer/context/editor-context'

import { useJsonObjectInput } from '@/composables/use-json-object-input'
import { buildSampleInput } from '@/core/data-source'
import { useDocumentActions } from '@/designer/services/document-actions'

import { usePreviewRenderer } from './use-preview-renderer'

export function useDocumentPreview(ctx: EditorContext) {
  const store = ctx.store()
  const frameRef = ref<HTMLIFrameElement | null>(null)
  const dataPanelOpen = ref(false)
  const inputPending = ref(false)
  const input = useJsonObjectInput({
    objectRequired: 'designer.previewDialog.objectRequiredMessage',
    parseFailed: 'designer.previewDialog.jsonParseFailedMessage',
  })
  const { renderPreviewHtml } = useDocumentActions(ctx)
  const renderer = usePreviewRenderer({
    capture(error) {
      return ctx.errors.capture(error, { source: 'preview.render' })
    },
    frame: frameRef,
    render: renderPreviewHtml,
  })
  let timer: ReturnType<typeof setTimeout> | undefined

  function clearPending(): void {
    clearTimeout(timer)
    inputPending.value = false
    renderer.invalidate()
  }

  function resetToSample(): void {
    input.reset(buildSampleInput(store.document.data))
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
      void ctx.commands.dispatch('preview.print', target)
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
        if (store.ui.activeDialog.name !== 'preview') {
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
    () => [store.ui.activeDialog.name, store.ui.activeDialog.previewInput],
    ([name, previewInput]) => {
      clearPending()
      if (name !== 'preview') {
        return
      }
      input.reset(
        (previewInput as Record<string, unknown> | undefined) ??
          buildSampleInput(store.document.data),
      )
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

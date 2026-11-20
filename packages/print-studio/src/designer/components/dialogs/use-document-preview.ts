import type { EditorContext } from '@/designer/context/editor-context'

import { buildSampleInput } from '@/core/data-source'
import { useDocumentActions } from '@/designer/services/document-actions'

import type { PrintPreviewSource } from './print-preview-source'

import { usePrintPreview } from './use-print-preview'

/** 将设计器的文档和弹窗状态适配到共用打印预览。 */
export function createDocumentPreviewSource(
  ctx: EditorContext,
): PrintPreviewSource {
  const store = ctx.store()
  const { renderPreviewHtml } = useDocumentActions(ctx)

  return {
    capture(error) {
      return ctx.errors.capture(error, { source: 'preview.render' })
    },
    close() {
      store.ui.closeDialog()
    },
    getSampleInput() {
      return buildSampleInput(store.document.data)
    },
    get imageLoadTimeoutMs() {
      return store.config.data.rendering.imageLoadTimeoutMs
    },
    get name() {
      return store.document.data.name
    },
    print(target) {
      void ctx.commands.dispatch('preview.print', target)
    },
    render: renderPreviewHtml,
    get request() {
      if (store.ui.activeDialog.name === 'preview') {
        return store.ui.activeDialog
      }
      return undefined
    },
    get revision() {
      return store.ui.restoreRevision
    },
  }
}

export function useDocumentPreview(
  ctx: EditorContext,
  options: Parameters<typeof usePrintPreview>[1] = {},
) {
  return usePrintPreview(createDocumentPreviewSource(ctx), options)
}

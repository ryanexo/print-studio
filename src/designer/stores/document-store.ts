import { defineStore } from 'pinia'
import { onScopeDispose, ref, watch } from 'vue'

import type { PrintDocument } from '@/core/types'

import { createSeedDocument, deserializeDocument } from '@/core/document-model'
import { DesignerException } from '@/core/errors'
import { getErrorRuntime } from '@/designer/plugins/error-handling'
import { trans } from '@/locales/runtime'

import type { createUiStore } from './ui-store'

const STORAGE_KEY = 'print-studio:document'

function loadInitialDocument(): PrintDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const { document: doc, skippedTypes } = deserializeDocument(
        JSON.parse(raw),
      )
      if (skippedTypes.length > 0) {
        console.warn(
          trans('designer.documentStore.skippedElementTypesDetail', {
            elementTypes: skippedTypes.join(', '),
          }),
        )
      }
      return doc
    }
  } catch (error) {
    // 自动保存损坏：重置为种子文档，并经全局兜底告知用户。
    // capture 是微任务异步执行，toast 触发时 store 与 toast 管道均已就绪。
    const exception = new DesignerException(
      trans('designer.documentStore.autoSaveRestoreFailed'),
      {
        cause: error,
        code: 'document.restore-failed',
        detail: trans('designer.documentStore.autoSaveRestoreFailedDetail'),
      },
    )
    void getErrorRuntime().capture(exception, { source: 'store.init' })
  }
  return createSeedDocument()
}

export function createDocumentStore(deps: {
  commitHistory(): void
  resetHistory(): void
  resetSession(): void
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-document', () => {
    const toast = deps.ui.toast

    const document = ref<PrintDocument>(loadInitialDocument())

    let saveTimer: ReturnType<typeof setTimeout> | undefined

    watch(
      document,
      () => {
        clearTimeout(saveTimer)
        saveTimer = setTimeout(() => {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(document.value))
          } catch (error) {
            const exception = new DesignerException(
              trans('designer.documentStore.autoSaveFailed'),
              {
                cause: error,
                code: 'document.autosave-failed',
              },
            )
            void getErrorRuntime().capture(exception, {
              source: 'store.autosave',
            })
          }
        }, 600)
      },
      { deep: true },
    )

    function newDocument(): void {
      document.value = createSeedDocument()
      document.value.pages[0].elements = []
      document.value.pages[0].name = trans(
        'designer.documentStore.initialPageName',
      )
      deps.resetSession()

      deps.commitHistory()
      toast(trans('designer.documentStore.documentCreatedMessage'))
    }

    function loadDocumentJson(json: string): void {
      let parsed: unknown
      try {
        parsed = JSON.parse(json)
      } catch (error) {
        // JSON 语法错误发生在 deserializeDocument 之前，包装为领域异常统一提示
        throw new DesignerException(
          trans('designer.documentStore.invalidDocumentMessage'),
          {
            cause: error,
            code: 'document.invalid',
          },
        )
      }
      const { document: doc, skippedTypes } = deserializeDocument(parsed)
      document.value = doc
      deps.resetSession()

      deps.resetHistory()
      if (skippedTypes.length > 0) {
        toast(
          trans('designer.documentStore.skippedElementTypesMessage', {
            elementTypes: skippedTypes.join(', '),
          }),
          'error',
        )
      } else {
        toast(
          trans('designer.documentStore.documentOpenedMessage', {
            documentName: doc.name,
          }),
          'success',
        )
      }
    }

    function renameDocument(name: string): void {
      if (name.trim()) {
        document.value.name = name.trim()
        deps.commitHistory()
      }
    }

    onScopeDispose(() => clearTimeout(saveTimer))
    return {
      create: newDocument,
      data: document,
      loadJson: loadDocumentJson,
      rename: renameDocument,
    }
  })()
}

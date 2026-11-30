import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, watch } from 'vue'

import type { ErrorRuntime } from '../../components/error-fallback/core'
import type { ElementRegistry } from '../../core/element-registry'
import type { PrintDocument } from '../../core/types'
import type { DocumentStorage, PreferenceStorage } from '../../designer-types'
import type { ParserRegistry } from '../../parser/types'
import type { createUiStore } from './ui-store'

import {
  assertDocumentHasPages,
  createSeedDocument,
  deserializeDocument,
} from '../../core/document-model'
import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'
import { getErrorRuntime } from '../plugins/error-handling'
import { createWelcomeDocument } from '../template-library/builtin-templates'

const STORAGE_KEY = 'print-studio:document'

/** 文档持久化存储契约的重导出，供文档域配置使用。 */
export type { DocumentStorage } from '../../designer-types'

/** 文档域 store 的装配选项。 */
export interface DocumentStoreOptions {
  /** 新建文档工厂；缺省使用内置种子文档 */
  createDocument?: () => PrintDocument
  /** 元素注册表：反序列化时识别与跳过未知元素类型 */
  elements?: ElementRegistry
  /** 错误运行时：加载与自动保存异常的兜底上报通道 */
  errors?: ErrorRuntime
  /** 初始打印文档：优先于持久化存储加载 */
  initialDocument?: PrintDocument
  /** 保存处理器：配置后启用 `save()`，接收文档快照 */
  onSave?: (document: PrintDocument) => Promise<void>
  /** 解析器注册表 */
  parsers?: ParserRegistry
  /** 是否持久化偏好设置 */
  persistPreferences?: boolean
  /** 偏好设置存储 */
  preferenceStorage?: PreferenceStorage
  /** 文档自动保存的存储通道；`false` 关闭自动保存，缺省写 localStorage */
  storage?: DocumentStorage | false
  /** 加载 `initialDocument` 时跳过未知元素类型是否视为错误 */
  strictInitialDocument?: boolean
}

/**
 * 解析初始文档：依次尝试 `initialDocument`、持久化存储中的自动保存文档，
 * 都不可用时回退到 `createDocument` 工厂或内置欢迎模板。
 */
function loadInitialDocument(options: DocumentStoreOptions): PrintDocument {
  if (options.initialDocument) {
    const result = deserializeDocument(
      cloneDeep(options.initialDocument),
      options.elements,
    )
    if (options.strictInitialDocument && result.skippedTypes.length > 0) {
      throw new DesignerException(
        trans('designer.documentStore.skippedElementTypesMessage', {
          elementTypes: result.skippedTypes.join(', '),
        }),
        { code: 'document.unsupported-elements' },
      )
    }
    return result.document
  }
  try {
    let raw: null | string = null
    if (options.storage) {
      raw = options.storage.get()
    } else if (options.storage !== false) {
      raw = localStorage.getItem(STORAGE_KEY)
    }
    if (raw) {
      const { document: doc, skippedTypes } = deserializeDocument(
        JSON.parse(raw),
        options.elements,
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
    void (options.errors ?? getErrorRuntime()).capture(exception, {
      source: 'store.init',
    })
  }
  // 无业务上下文（无 initialDocument、无存储文档、无自定义工厂）时
  // 打开内置欢迎模板：自洽、可直接试用，避免空白画布或缺失数据源的困惑。
  const document =
    options.createDocument?.() ??
    deserializeDocument(createWelcomeDocument(), options.elements).document

  assertDocumentHasPages(document)
  return document
}

/**
 * 文档领域 store：打印文档数据（PrintDocument）的唯一来源与持久化入口。
 *
 * 职责：
 * - 初始文档加载（注入文档 / 自动恢复 / 欢迎模板）；
 * - 自动保存：文档变更后防抖写入存储通道；
 * - 脏标记 `dirty`：当前文档与最近一次保存快照的差异；
 * - 保存（`save`，需配置 `onSave`）、新建（`create`）、加载（`load` / `loadJson`）；
 * - 预览（`beginPreview` / `finishPreview`）与临时会话（`beginTemporary` /
 *   `finishTemporary`），供打印预览和教程等场景临时切换文档。
 *
 * 页面、元素、参考线、数据源与循环区块的数据都存于 `document.data`，
 * 由各领域 store 直接在其上修改，由聚合入口装配依赖，经
 * `store.document.*` 命名空间访问。
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * editor.document.data.name          // 读取文档数据
 * editor.document.rename('报价单')    // 重命名并提交历史
 * await editor.document.save()       // 触发 onSave 持久化
 * ```
 */
export function createDocumentStore(
  deps: DocumentStoreOptions & {
    beginPreviewHistory(): void
    commitHistory(): void
    finishPreviewHistory(keep: boolean): void
    resetHistory(): void
    resetPreviewSession(restoreDocument: () => void): void
    resetSession(): void
    ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
  },
) {
  return defineStore('editor-document', () => {
    const toast = deps.ui.toast

    const document = ref<PrintDocument>(loadInitialDocument(deps))
    const savedSnapshot = ref(JSON.stringify(document.value))
    const saving = ref(false)
    const previewDocuments = ref<PrintDocument[]>([])
    const temporarySession = ref<null | {
      document: PrintDocument
      savedSnapshot: string
    }>(null)
    const dirty = computed(
      () =>
        JSON.stringify(previewDocuments.value[0] ?? document.value) !==
        savedSnapshot.value,
    )
    let savePromise: Promise<void> | undefined
    let documentGeneration = 0

    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let persistenceSuspensions = 0

    /** 暂停自动保存，返回解除暂停的函数；引用计数为 0 后恢复防抖写入。 */
    function suspendPersistence(): () => void {
      persistenceSuspensions += 1
      clearTimeout(saveTimer)
      let released = false
      return () => {
        if (!released) {
          persistenceSuspensions -= 1
          released = true
        }
      }
    }

    watch(
      [document, temporarySession, previewDocuments],
      () => {
        clearTimeout(saveTimer)
        if (temporarySession.value || previewDocuments.value.length > 0) {
          return
        }
        if (deps.storage === false || persistenceSuspensions > 0) {
          return
        }

        saveTimer = setTimeout(() => {
          if (persistenceSuspensions > 0) {
            return
          }
          try {
            if (deps.storage) {
              deps.storage.set(JSON.stringify(document.value))
            } else {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(document.value))
            }
          } catch (error) {
            const exception = new DesignerException(
              trans('designer.documentStore.autoSaveFailed'),
              {
                cause: error,
                code: 'document.autosave-failed',
              },
            )
            void (deps.errors ?? getErrorRuntime()).capture(exception, {
              source: 'store.autosave',
            })
          }
        }, 600)
      },
      { deep: true },
    )

    // A closing editor dialog must not roll its preview back into a replacement document.
    function discardPreviews(): void {
      while (previewDocuments.value.length) {
        previewDocuments.value.pop()
        deps.finishPreviewHistory(false)
      }
    }

    function newDocument(): void {
      const nextDocument = deps.createDocument?.() ?? createSeedDocument()
      assertDocumentHasPages(nextDocument)

      discardPreviews()
      documentGeneration += 1
      document.value = nextDocument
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
      const { document: doc, skippedTypes } = deserializeDocument(
        parsed,
        deps.elements,
      )
      discardPreviews()
      documentGeneration += 1
      document.value = doc
      savedSnapshot.value = JSON.stringify(doc)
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

    function loadDocument(value: PrintDocument): void {
      loadDocumentJson(JSON.stringify(value))
    }

    /** 导出文档快照（深拷贝）：宿主边界读取与保存流程共用，避免外部持有内部响应式引用 */
    function getDocument(): PrintDocument {
      return cloneDeep(previewDocuments.value[0] ?? document.value)
    }

    function getPersistentDocument(): PrintDocument {
      return cloneDeep(
        temporarySession.value?.document ??
          previewDocuments.value[0] ??
          document.value,
      )
    }

    function beginPreview(): void {
      clearTimeout(saveTimer)
      deps.beginPreviewHistory()
      previewDocuments.value.push(cloneDeep(document.value))
    }

    function resetPreview(): void {
      const initialDocument = previewDocuments.value.at(-1)
      if (initialDocument) {
        deps.resetPreviewSession(() => {
          document.value = cloneDeep(initialDocument)
        })
        deps.resetHistory()
      }
    }

    function finishPreview(keep: boolean): void {
      if (previewDocuments.value.length === 0) {
        return
      }
      if (!keep) {
        resetPreview()
      }
      previewDocuments.value.pop()
      deps.finishPreviewHistory(keep)
    }

    function beginTemporary(value: PrintDocument): void {
      if (temporarySession.value || saving.value) {
        throw new Error('Document session is busy')
      }

      assertDocumentHasPages(value)
      clearTimeout(saveTimer)
      temporarySession.value = {
        document: getDocument(),
        savedSnapshot: savedSnapshot.value,
      }
      discardPreviews()
      documentGeneration += 1
      document.value = cloneDeep(value)
      deps.resetSession()
      deps.resetHistory()
    }

    function finishTemporary(keep: boolean): void {
      const session = temporarySession.value
      if (!session) {
        return
      }

      discardPreviews()
      documentGeneration += 1
      if (!keep) {
        document.value = session.document
      }
      savedSnapshot.value = session.savedSnapshot
      temporarySession.value = null
      deps.resetSession()
    }

    function save(): Promise<void> {
      if (temporarySession.value) {
        toast(trans('designer.documentStore.saveAfterTemporarySession'))
        return Promise.resolve()
      }
      if (savePromise) {
        return savePromise
      }
      const onSave = deps.onSave
      if (!onSave) {
        throw new Error('No template save handler configured')
      }
      const snapshot = getDocument()
      const serialized = JSON.stringify(snapshot)
      const generation = documentGeneration
      saving.value = true
      savePromise = Promise.resolve()
        .then(() => onSave(snapshot))
        .then(() => {
          if (generation === documentGeneration) {
            savedSnapshot.value = serialized
          }
        })
        .finally(() => {
          saving.value = false
          savePromise = undefined
        })
      return savePromise
    }

    onScopeDispose(() => clearTimeout(saveTimer))
    return {
      beginPreview,
      beginTemporary,
      create: newDocument,
      data: document,
      dirty,
      finishPreview,
      finishTemporary,
      getDocument,
      getPersistentDocument,
      hasSaveHandler: Boolean(deps.onSave),
      load: loadDocument,
      loadJson: loadDocumentJson,
      rename: renameDocument,
      resetPreview,
      save,
      saving,
      suspendPersistence,
    }
  })()
}

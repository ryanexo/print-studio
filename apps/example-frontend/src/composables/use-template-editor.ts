import type { DesignerConfig } from '@printstack/example-contracts'
import type {
  Designer,
  ErrorRuntime,
  PrintDocument,
} from '@printstack/print-studio'
import type { Ref } from 'vue'

import { trans } from '@printstack/print-studio'

import type { ApiTemplate, ApiTemplateSummary } from '../api'

import {
  deleteTemplate,
  getDefaultTemplate,
  getTemplate,
  saveTemplate,
} from '../api'
import {
  createDesignerForTemplate,
  createRemoteTemplatePlugin,
} from '../services/designer'

interface Dependencies {
  clearError(): void
  designerConfig: Ref<DesignerConfig | undefined>
  designerLoading: Ref<boolean>
  editorContainer: Ref<HTMLElement | undefined>
  editorName: Ref<string>
  editorVisible: Ref<boolean>
  errors: ErrorRuntime
  loadDesignerConfig(): Promise<void>
  loadTemplates(): Promise<void>
  showNotice(message: string): void
}

export function useTemplateEditor(dependencies: Dependencies) {
  const {
    clearError,
    designerConfig,
    designerLoading,
    editorContainer,
    editorName,
    editorVisible,
    errors,
    loadDesignerConfig,
    loadTemplates,
    showNotice,
  } = dependencies
  let designer: Designer | undefined
  let editorSession: AbortController | undefined
  let savedName = ''
  let saving = false

  async function refreshTemplates(): Promise<void> {
    try {
      await loadTemplates()
    } catch (error) {
      await errors.capture(error, { source: 'example.templates.refresh' })
    }
  }

  function createSaveHandler(
    initialRecord: ApiTemplate,
    session: AbortController,
  ) {
    let record = initialRecord

    return async (document: PrintDocument) => {
      const name = editorName.value.trim()
      if (!name) {
        throw new Error(trans('example.editor.nameRequired'))
      }

      saving = true
      try {
        record = await saveTemplate({
          description: record.description,
          document,
          id: record.id || undefined,
          name,
        })
        if (session.signal.aborted) {
          return
        }
        savedName = record.name
        if (editorName.value.trim() === name) {
          editorName.value = savedName
        }
        showNotice(trans('example.editor.saved'))
        await refreshTemplates()
      } finally {
        saving = false
      }
    }
  }

  async function openTemplateEditor(templateId?: string): Promise<void> {
    if (editorSession) {
      return
    }

    const session = new AbortController()
    editorSession = session
    designerLoading.value = true
    editorVisible.value = true
    clearError()

    try {
      const record = templateId
        ? await getTemplate(templateId, session.signal)
        : await getDefaultTemplate(session.signal)
      if (!designerConfig.value) {
        await loadDesignerConfig()
      }
      session.signal.throwIfAborted()
      const config = designerConfig.value
      const container = editorContainer.value
      if (!config || !container) {
        throw new Error('Designer configuration or mount target is missing')
      }

      savedName = record.name
      editorName.value = record.name
      const studio = createDesignerForTemplate(
        record.document,
        createSaveHandler(record, session),
        errors,
      )
      designer = studio
      await studio.use(createRemoteTemplatePlugin(config.templateManifestUrl))
      session.signal.throwIfAborted()
      designerLoading.value = false
      await studio.mount({ el: container, settings: config.settings })
    } catch (error) {
      if (!session.signal.aborted) {
        disposeEditor()
        await errors.capture(error, { source: 'example.editor.open' })
      }
    } finally {
      if (editorSession === session) {
        designerLoading.value = false
      }
    }
  }

  function disposeEditor(): void {
    editorSession?.abort()
    editorSession = undefined
    designer?.dispose()
    designer = undefined
    editorVisible.value = false
    designerLoading.value = false
    editorName.value = ''
    savedName = ''
  }

  function closeTemplateEditor(): void {
    if (saving) {
      return
    }
    if (
      (designer?.document.dirty || editorName.value !== savedName) &&
      !window.confirm(trans('example.editor.confirmDiscard'))
    ) {
      return
    }
    disposeEditor()
  }

  async function createTemplate(): Promise<void> {
    await openTemplateEditor()
  }

  async function removeTemplate(template: ApiTemplateSummary): Promise<void> {
    if (
      !window.confirm(
        trans('example.templates.confirmDelete', { name: template.name }),
      )
    ) {
      return
    }
    clearError()
    try {
      await deleteTemplate(template.id)
      await refreshTemplates()
      showNotice(trans('example.templates.deleted'))
    } catch (error) {
      await errors.capture(error, { source: 'example.templates.delete' })
    }
  }

  return {
    closeTemplateEditor,
    createTemplate,
    disposeEditor,
    openTemplateEditor,
    removeTemplate,
  }
}

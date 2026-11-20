import type { DocumentStorage } from '@/designer-types'
import type { EditorRuntimeOptions } from '@/designer/context/editor-runtime'

import { createStartupLoading } from '@/designer/components/startup/startup-loading'

import type { StartupStage } from './pipeline'

const DOCUMENT_STORAGE_KEY = 'print-studio:document'

/** 首次使用（无自动存档）时以欢迎模板作为初始文档，否则仅读取自动存档。 */
async function createInitialDocumentStorage(): Promise<DocumentStorage> {
  let fallback: null | string = null
  if (localStorage.getItem(DOCUMENT_STORAGE_KEY) === null) {
    const { loadBuiltinDocument } =
      await import('@/designer/template-library/builtin-templates')
    const welcomeDocument = await loadBuiltinDocument('welcome')
    fallback = JSON.stringify(welcomeDocument)
  }

  return {
    get: () => localStorage.getItem(DOCUMENT_STORAGE_KEY) ?? fallback,
    set: (document) => {
      localStorage.setItem(DOCUMENT_STORAGE_KEY, document)
    },
  }
}

export const initializePageStage: StartupStage = {
  run(context) {
    document.documentElement.setAttribute('theme-mode', 'dark')
    const loading = createStartupLoading(document.body, true, () =>
      window.location.reload(),
    )
    context.loading = loading
  },
}

export const loadApplicationStage: StartupStage = {
  progress: 'modules',
  async run(context) {
    const { createApplicationResources } = await import('./vue-application')
    context.application = createApplicationResources(context.lifecycle)
  },
}

export const prepareIntegrationStage: StartupStage = {
  async run(context) {
    let options = context.options
    if (!options.prepare && window.__PRINT_STUDIO_SAAS__?.enabled) {
      const { createSaasAppOptions } = await import('../saas')
      options = createSaasAppOptions(window.__PRINT_STUDIO_SAAS__)
    }

    const prepared = await options.prepare?.(context.application.errors)
    context.prepared = prepared ?? {}
    if (prepared?.dispose) {
      context.lifecycle.defer(prepared.dispose)
    }

    const designerOptions: EditorRuntimeOptions = {
      errors: context.application.errors,
      persistPreferences: true,
      rendering: { worker: true },
    }
    if (prepared?.designerOptions?.storage === undefined) {
      designerOptions.storage = await createInitialDocumentStorage()
    }

    context.designerOptions = {
      ...designerOptions,
      ...prepared?.designerOptions,
    }
  },
}

export const installDesignerStage: StartupStage = {
  progress: 'designer',
  async run(context) {
    const { installDesigner } =
      await import('@/designer/context/editor-context')
    const designer = installDesigner(
      context.application.app,
      context.designerOptions,
    )
    context.designer = designer
    context.lifecycle.defer(() => designer.dispose?.())
  },
}

export const installPluginsStage: StartupStage = {
  async run(context) {
    for (const plugin of context.prepared.plugins ?? []) {
      await context.designer.plugins.use(plugin)
    }
  },
}

export const restoreLocaleStage: StartupStage = {
  progress: 'locale',
  async run(context) {
    const { setupAppI18n } = await import('@/locales/setup')
    const dispose = await setupAppI18n(
      context.application.app,
      (error) => {
        void context.designer.errors.capture(error)
      },
      context.designerOptions.preferenceStorage,
    )
    context.lifecycle.defer(dispose)
  },
}

export const mountWorkspaceStage: StartupStage = {
  progress: 'workspace',
  async run(context) {
    const { nextTick } = await import('vue')
    const app = context.application.app
    const container = document.querySelector('#app')
    if (!container) {
      throw new Error('Application mount target #app was not found')
    }

    app.mount(container)
    context.lifecycle.defer(() => app.unmount())
    await nextTick()
  },
}

export const revealWorkspaceStage: StartupStage = {
  progress: 'ready',
  async run(context) {
    await context.loading?.dismiss()
  },
}

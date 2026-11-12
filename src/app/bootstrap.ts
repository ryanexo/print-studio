import { createPinia } from 'pinia'
import { createApp as createVueApp, nextTick } from 'vue'

import type { ErrorRuntime } from '@/components/error-fallback/core'
import type { StartupStage } from '@/designer/components/startup/startup-loading'
import type { EditorRuntimeOptions } from '@/designer/context/editor-runtime'
import type { PluginInput } from '@/designer/plugins/types'

import { installDesigner } from '@/designer/context/editor-context'
import { getErrorRuntime } from '@/designer/plugins/error-handling'
import { setupAppI18n } from '@/locales/setup'

import App from './app.vue'

export interface AppBootstrapOptions {
  prepare?: (errors: ErrorRuntime) => Promise<{
    designerOptions?: EditorRuntimeOptions
    dispose?: () => void
    plugins?: PluginInput[]
  }>
}

export async function createApp(
  showStage: (stage: StartupStage) => Promise<void>,
  options: AppBootstrapOptions = {},
): Promise<void> {
  const app = createVueApp(App)
  app.use(createPinia())

  const errors = getErrorRuntime()
  const prepared = await options.prepare?.(errors)
  const designerOptions: EditorRuntimeOptions = {
    errors,
    persistPreferences: true,
    rendering: { worker: true },
    storage: {
      get: () => localStorage.getItem('print-studio:document'),
      set: (document) =>
        localStorage.setItem('print-studio:document', document),
    },
    ...prepared?.designerOptions,
  }

  let ctx: ReturnType<typeof installDesigner> | undefined
  try {
    await showStage('designer')
    ctx = installDesigner(app, designerOptions)
    const context = ctx
    for (const plugin of prepared?.plugins ?? []) {
      await context.plugins.use(plugin)
    }

    await showStage('locale')
    await setupAppI18n(
      app,
      (error) => {
        void context.errors.capture(error)
      },
      designerOptions.preferenceStorage,
    )

    await showStage('workspace')
    app.mount('#app')
    await nextTick()
  } catch (error) {
    ctx?.dispose?.()
    prepared?.dispose?.()
    throw error
  }
}

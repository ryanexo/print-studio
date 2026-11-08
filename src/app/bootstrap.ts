import { createPinia } from 'pinia'
import { createApp as createVueApp, nextTick } from 'vue'

import type { StartupStage } from '@/designer/components/startup/startup-loading'

import { installDesigner } from '@/designer/context/editor-context'
import { setupAppI18n } from '@/locales/setup'

import App from './app.vue'

export async function createApp(
  showStage: (stage: StartupStage) => Promise<void>,
): Promise<void> {
  const app = createVueApp(App)
  app.use(createPinia())

  await showStage('designer')
  const ctx = installDesigner(app, { rendering: { worker: true } })

  await showStage('locale')
  await setupAppI18n(app, (error) => {
    void ctx.errors.capture(error)
  })

  await showStage('workspace')
  app.mount('#app')
  await nextTick()
}

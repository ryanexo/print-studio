import { createPinia } from 'pinia'
import { createApp as createVueApp, nextTick } from 'vue'

import { installDesigner } from '@/designer/context/editor-context'
import { setupAppI18n } from '@/locales/setup'

import App from './app.vue'

import 'tdesign-vue-next/es/style/index.css'

import './styles/tdesign-theme.css'
import './styles/main.css'

export type StartupStage =
  'designer' | 'locale' | 'modules' | 'ready' | 'workspace'

export async function createApp(
  showStage: (stage: StartupStage) => Promise<void>,
): Promise<void> {
  document.documentElement.setAttribute('theme-mode', 'dark')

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

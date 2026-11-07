import { createPinia } from 'pinia'
import { createApp as createVueApp } from 'vue'

import { installDesigner } from '@/designer/context/editor-context'
import { setupAppI18n } from '@/locales/setup'

import App from './app.vue'

import 'tdesign-vue-next/es/style/index.css'

import './styles/tdesign-theme.css'
import './styles/main.css'

async function createApp(): Promise<void> {
  document.documentElement.setAttribute('theme-mode', 'dark')

  const app = createVueApp(App)

  app.use(createPinia())

  const ctx = installDesigner(app, { rendering: { worker: true } })

  await setupAppI18n(app, (error) => {
    void ctx.errors.capture(error)
  })

  app.mount('#app')
}

void createApp()

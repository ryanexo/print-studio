import type { App } from 'vue'

import { createPinia } from 'pinia'

export function installState(app: App) {
  app.use(createPinia())
}

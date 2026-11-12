import { createPinia, disposePinia } from 'pinia'
import { createApp } from 'vue'

import { getErrorRuntime } from '@/designer/plugins/error-handling'

import type { ApplicationResources } from './context'
import type { StartupLifecycle } from './lifecycle'

import App from '../app.vue'

export function createApplicationResources(
  lifecycle: StartupLifecycle,
): ApplicationResources {
  const app = createApp(App)
  const pinia = createPinia()
  lifecycle.defer(() => disposePinia(pinia))
  app.use(pinia)

  return { app, errors: getErrorRuntime() }
}

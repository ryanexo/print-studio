import type { SaasAppOptions } from '../plugins/saas/app'

import { createStartupLoading } from '../designer/components/startup/startup-loading'

import 'tdesign-vue-next/es/style/index.css'

import '../styles/tdesign-theme.css'
import '../styles/main.css'

declare global {
  interface Window {
    __PRINT_STUDIO_SAAS__?: SaasAppOptions
  }
}

async function start(): Promise<void> {
  document.documentElement.setAttribute('theme-mode', 'dark')

  const loading = createStartupLoading(document.body, true)

  try {
    await loading.showStage('modules')
    const { createApp } = await import('./bootstrap')
    let options
    if (window.__PRINT_STUDIO_SAAS__?.enabled) {
      const { createSaasAppOptions } = await import('../plugins/saas/app')
      options = createSaasAppOptions(window.__PRINT_STUDIO_SAAS__)
    }
    await createApp(loading.showStage, options)
    await loading.showStage('ready')
    await loading.dismiss()
  } catch (error) {
    loading.fail()
    throw error
  }
}

void start()

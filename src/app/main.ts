import { createStartupLoading } from '../designer/components/startup/startup-loading'

import 'tdesign-vue-next/es/style/index.css'

import '../styles/tdesign-theme.css'
import '../styles/main.css'

async function start(): Promise<void> {
  document.documentElement.setAttribute('theme-mode', 'dark')

  const loading = createStartupLoading(document.body, true)

  try {
    await loading.showStage('modules')
    const { createApp } = await import('./bootstrap')
    await createApp(loading.showStage)
    await loading.showStage('ready')
    await loading.dismiss()
  } catch (error) {
    loading.fail()
    throw error
  }
}

void start()

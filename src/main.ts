import { createStartupLoading } from './designer/startup-loading'

async function start(): Promise<void> {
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

import { startWithLoading } from '@printstack/print-studio/startup'

const container = document.getElementById('app')
if (!container) {
  throw new Error('Application mount target #app was not found')
}

const lifetime = new AbortController()
let disposeMountedApp: (() => void) | undefined
import.meta.hot?.dispose(() => {
  lifetime.abort()
  disposeApp()
})

function disposeApp(): void {
  const dispose = disposeMountedApp
  disposeMountedApp = undefined
  dispose?.()
}

void startWithLoading(
  container,
  async (onStageChange) => {
    const { createApp } = await import('./bootstrap')
    lifetime.signal.throwIfAborted()
    const app = await createApp(
      container,
      { onStageChange, showLoading: false },
      lifetime.signal,
    )
    disposeMountedApp = app.dispose
    if (lifetime.signal.aborted) {
      disposeApp()
      lifetime.signal.throwIfAborted()
    }
    await app.ready
  },
  { fullscreen: true, signal: lifetime.signal },
).catch((error: unknown) => {
  disposeApp()
  if (!lifetime.signal.aborted) {
    console.error(error)
  }
})

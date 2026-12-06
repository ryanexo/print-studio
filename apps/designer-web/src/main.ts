import { createApp } from './bootstrap'

const container = document.getElementById('app')
if (!container) {
  throw new Error('Application mount target #app was not found')
}

const app = await createApp(container, 'standalone')
void app.ready.catch(() => {
  // The designer reports startup errors and provides the reload action.
})
import.meta.hot?.dispose(app.dispose)

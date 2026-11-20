import { createApp } from './bootstrap'

const container = document.getElementById('app')
if (!container) {
  throw new Error('Application mount target #app was not found')
}
const app = createApp(container)
import.meta.hot?.dispose(app.dispose)
void app.ready.catch(console.error)

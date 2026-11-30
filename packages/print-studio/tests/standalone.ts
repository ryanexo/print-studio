import { createDesigner } from '@printstack/print-studio'

const container = document.getElementById('app')
if (!container) {
  throw new Error('Application mount target #app was not found')
}

const studio = createDesigner({
  persistPreferences: true,
  rendering: { worker: true },
  storage: {
    get: () => localStorage.getItem('print-studio:document'),
    set: (document: string) =>
      localStorage.setItem('print-studio:document', document),
  },
})
void studio
  .mount({
    el: container,
    mode: 'standalone',
    startup: { onRetry: () => window.location.reload() },
  })
  .catch(() => {})
import.meta.hot?.dispose(() => studio.dispose())

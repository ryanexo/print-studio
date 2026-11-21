import type { DesignerMountOptions } from '@printstack/print-studio'

import { createDesigner } from '@printstack/print-studio'

const DOCUMENT_STORAGE_KEY = 'print-studio:document'

export function createApp(el: HTMLElement) {
  const studio = createDesigner({
    persistPreferences: true,
    rendering: { worker: true },
    storage: {
      get: () => localStorage.getItem(DOCUMENT_STORAGE_KEY),
      set: (document: string) =>
        localStorage.setItem(DOCUMENT_STORAGE_KEY, document),
    },
  })
  const options: DesignerMountOptions = {
    el,
    mode: 'standalone',
    startup: {
      onRetry: () => window.location.reload(),
    },
  }
  return { dispose: studio.dispose, ready: studio.mount(options) }
}

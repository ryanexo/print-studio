import type { DesignerMountOptions } from '@printstack/print-studio'

import { createDesigner } from '@printstack/print-studio'
import { createPrintConnection } from '@printstack/print-studio/client'

const DOCUMENT_STORAGE_KEY = 'print-studio:document'

/** 使用 Web 应用的存储和启动选项挂载设计器。 */
export function createApp(
  el: HTMLElement,
  mode: DesignerMountOptions['mode'] = 'iframe',
) {
  const studio = createDesigner({
    persistPreferences: true,
    rendering: { worker: true },
    storage: {
      get: () => localStorage.getItem(DOCUMENT_STORAGE_KEY),
      set: (document: string) =>
        localStorage.setItem(DOCUMENT_STORAGE_KEY, document),
    },
  })
  const connection = createPrintConnection()
  studio.use(connection.plugin)
  const options: DesignerMountOptions = {
    el,
    mode,
    startup: {
      onRetry: () => window.location.reload(),
    },
  }
  return {
    dispose() {
      studio.dispose()
      connection.dispose()
    },
    ready: studio.mount(options),
  }
}

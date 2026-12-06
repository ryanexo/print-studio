import type { DesignerMountOptions } from '@printstack/print-studio'

import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { createDesigner, loadBuiltinDocument } from '@printstack/print-studio'

const DOCUMENT_STORAGE_KEY = 'print-studio:document'

/** 使用 Web 应用的存储和启动选项挂载设计器。 */
export async function createApp(
  el: HTMLElement,
  mode: DesignerMountOptions['mode'] = 'iframe',
) {
  const welcomeDocument = JSON.stringify(await loadBuiltinDocument('welcome'))
  const studio = createDesigner({
    persistPreferences: true,
    storage: {
      get: () => localStorage.getItem(DOCUMENT_STORAGE_KEY) ?? welcomeDocument,
      set: (document: string) =>
        localStorage.setItem(DOCUMENT_STORAGE_KEY, document),
    },
  })
  const options: DesignerMountOptions = {
    el,
    mode,
    startup: {
      onRetry: () => window.location.reload(),
    },
  }
  const connection = createPrintClient()

  studio.use(createPrintPlugin({ client: connection }))

  return {
    dispose() {
      studio.dispose()
      connection.dispose()
    },
    ready: studio.mount(options),
  }
}

import type { DesignerMountOptions } from '@printstack/print-studio'

import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { createDesigner, loadBuiltinDocument } from '@printstack/print-studio'

import { createDesktopMenu } from './desktop-menu'

const DOCUMENT_STORAGE_KEY = 'print-studio:document'

/** 使用 Web 应用的存储和启动选项挂载设计器。 */
export async function createApp(
  el: HTMLElement,
  startup: DesignerMountOptions['startup'],
  signal: AbortSignal,
) {
  const welcomeDocument = JSON.stringify(await loadBuiltinDocument('welcome'))
  signal.throwIfAborted()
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
    mode: 'standalone',
    startup,
  }
  const connection = createPrintClient()

  function dispose(): void {
    try {
      studio.dispose()
    } finally {
      connection.dispose()
    }
  }

  try {
    await studio.use(createPrintPlugin({ client: connection }))
    await studio.use(createDesktopMenu(connection))
    signal.throwIfAborted()
    return { dispose, ready: studio.mount(options) }
  } catch (error) {
    dispose()
    throw error
  }
}

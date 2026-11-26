import { contextBridge } from 'electron'

import type { PrintPreviewApi } from '@/shared/print-preview'

import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()
const api: PrintPreviewApi = {
  confirm: () => ipc.invoke('preview:confirm'),
  fail: () => ipc.invoke('preview:fail'),
  getData: () => ipc.invoke('preview:data'),
}

installPreloadTheme('page')
contextBridge.exposeInMainWorld('printPreview', api)

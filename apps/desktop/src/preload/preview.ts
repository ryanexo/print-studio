import { contextBridge } from 'electron'

import type { PrintPreviewApi } from '../shared/print-preview'

import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()
const api: PrintPreviewApi = {
  action: (action) => ipc.invoke('window:page-action', action),
  confirm: () => ipc.invoke('preview:confirm'),
  fail: () => ipc.invoke('preview:fail'),
  getData: () => ipc.invoke('preview:data'),
  listPrinters: (refresh) => ipc.invoke('preview:printers', refresh === true),
  onState: (listener) => ipc.subscribe('window:page-state', listener),
  openPrinterPreferences: (printerName) =>
    ipc.invoke('preview:printer-preferences', printerName),
  update: (settings) => ipc.invoke('preview:update', settings),
}

installPreloadTheme('page')
contextBridge.exposeInMainWorld('printPreview', api)

import { contextBridge, ipcRenderer } from 'electron'

import type {
  DesktopApi,
  MenuAction,
  PrinterSelection,
} from '../shared/contracts'

const api: DesktopApi = {
  completePrinterSelection(id, name) {
    return ipcRenderer.invoke('printers:selection:complete', { id, name })
  },
  configure(config) {
    return ipcRenderer.invoke('server:configure', config)
  },
  createPairing() {
    return ipcRenderer.invoke('pairing:create')
  },
  getPrinterSelection() {
    return ipcRenderer.invoke('printers:selection')
  },
  listJobs() {
    return ipcRenderer.invoke('jobs:list')
  },
  listLogs() {
    return ipcRenderer.invoke('logs:list')
  },
  listPrinters() {
    return ipcRenderer.invoke('printers:list')
  },
  onMenuAction(listener) {
    const handler = (_event: Electron.IpcRendererEvent, action: MenuAction) =>
      listener(action)
    ipcRenderer.on('menu:action', handler)
    return () => ipcRenderer.removeListener('menu:action', handler)
  },
  onOpenDocument(listener) {
    const handler = (_event: Electron.IpcRendererEvent, content: string) =>
      listener(content)
    ipcRenderer.on('document:opened', handler)
    return () => ipcRenderer.removeListener('document:opened', handler)
  },
  onPrinterSelection(listener) {
    const handler = (
      _event: Electron.IpcRendererEvent,
      request: null | PrinterSelection,
    ) => listener(request)
    ipcRenderer.on('printers:selection', handler)
    return () => ipcRenderer.removeListener('printers:selection', handler)
  },
  openDocument() {
    return ipcRenderer.invoke('document:open')
  },
  reconnect() {
    return ipcRenderer.invoke('server:reconnect')
  },
  removeJob(id) {
    return ipcRenderer.invoke('jobs:remove', id)
  },
  revokeTrust(id) {
    return ipcRenderer.invoke('pairing:revoke', id)
  },
  saveDocument(document) {
    return ipcRenderer.invoke('document:save', document)
  },
  serverInfo() {
    return ipcRenderer.invoke('server:info')
  },
  submit(request) {
    return ipcRenderer.invoke('jobs:submit', request)
  },
}

contextBridge.exposeInMainWorld('desktop', api)

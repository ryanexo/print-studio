import { contextBridge } from 'electron'
import { v7 as uuidv7 } from 'uuid'

import type {
  DesktopApi,
  DesktopDialogOpenRequest,
  DesktopDialogResult,
} from '../shared/contracts'
import type { InteractionApi } from '../shared/interaction'

import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()
installPreloadTheme('workspace')

async function openDialog(
  request: DesktopDialogOpenRequest,
): Promise<DesktopDialogResult> {
  const result = await ipc.invoke('dialog:open', request)
  if (typeof result === 'object' && result !== null) {
    throw new Error('无法打开对话框，请查看诊断日志。')
  }
  return result
}

const api: DesktopApi = {
  actOnJob(action, id, overrides) {
    return ipc.invoke('jobs:action', { action, id, overrides })
  },
  completePairingApproval(id, approved) {
    return ipc.invoke('pairing:approval:complete', { approved, id })
  },
  completePrinterSelection(id, name) {
    return ipc.invoke('printers:selection:complete', { id, name })
  },
  configure(config) {
    return ipc.invoke('server:configure', config)
  },
  createPairing() {
    return ipc.invoke('pairing:create')
  },
  getPairingApproval() {
    return ipc.invoke('pairing:approval')
  },
  getPrinterSelection() {
    return ipc.invoke('printers:selection')
  },
  getPrintPreferences() {
    return ipc.invoke('preference:get-print')
  },
  listJobs() {
    return ipc.invoke('jobs:list')
  },
  listLogs() {
    return ipc.invoke('logs:list')
  },
  listPrinters(refresh) {
    return ipc.invoke('printers:list', refresh === true)
  },
  onJobsChanged(listener) {
    return ipc.subscribe('jobs:changed', listener)
  },
  onPairingApproval(listener) {
    return ipc.subscribe('pairing:approval', listener)
  },
  onPrinterSelection(listener) {
    return ipc.subscribe('printers:selection', listener)
  },
  onServerChanged(listener) {
    return ipc.subscribe('server:changed', listener)
  },
  reconnect() {
    return ipc.invoke('server:reconnect')
  },
  removeJob(id) {
    return ipc.invoke('jobs:remove', id)
  },
  revokeTrust(id) {
    return ipc.invoke('pairing:revoke', id)
  },
  selectTlsFile() {
    return ipc.invoke('server:select-tls-file')
  },
  serverInfo() {
    return ipc.invoke('server:info')
  },
  setPrintPreferences(value) {
    return ipc.invoke('preference:set-print', value)
  },
  setTheme(mode) {
    return ipc.invoke('preference:set-theme', mode)
  },
  submit(request) {
    return ipc.invoke('jobs:submit', request)
  },
}

contextBridge.exposeInMainWorld('desktop', api)

const interaction: InteractionApi = {
  dialog: {
    async alert(options) {
      await openDialog({
        ...options,
        id: uuidv7(),
        kind: 'notice',
      })
    },
    async confirm(options) {
      const result = await openDialog({
        ...options,
        cancelLabel: options.cancelLabel ?? '取消',
        id: uuidv7(),
        kind: 'notice',
      })
      return result === true
    },
    dismiss(id) {
      return ipc.invoke('dialog:dismiss', id)
    },
    open(request) {
      return openDialog(request)
    },
    async prompt(options) {
      const result = await openDialog({
        ...options,
        id: uuidv7(),
        kind: 'prompt',
      })
      return typeof result === 'string' ? result : null
    },
  },
  notification: {
    show(options) {
      return ipc.invoke('notification:show', options)
    },
  },
  window: {
    action(action) {
      return ipc.invoke('window:action', action)
    },
    close(id) {
      return ipc.invoke('window:close', id)
    },
    closeAll() {
      return ipc.invoke('window:close-all')
    },
    destroy(id) {
      return ipc.invoke('window:destroy', id)
    },
    focus(id) {
      return ipc.invoke('window:focus', id)
    },
    get(id) {
      return ipc.invoke('window:get', id)
    },
    getAll() {
      return ipc.invoke('window:get-all')
    },
    getShellState() {
      return ipc.invoke('window:state')
    },
    hide(id) {
      return ipc.invoke('window:hide', id)
    },
    onCloseRequested(listener) {
      return ipc.subscribe('window:close-requested', listener)
    },
    onMessage(listener) {
      return ipc.subscribe('window:message', listener)
    },
    onState(listener) {
      return ipc.subscribe('window:state', listener)
    },
    open(options) {
      return ipc.invoke('window:open', options)
    },
    send(id, data) {
      return ipc.invoke('window:send', { data, id })
    },
    show(id) {
      return ipc.invoke('window:show', id)
    },
  },
}
contextBridge.exposeInMainWorld('interaction', interaction)

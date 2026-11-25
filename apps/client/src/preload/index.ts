import { contextBridge } from 'electron'

import type {
  DesktopApi,
  PairingApproval,
  PrinterSelection,
} from '../shared/contracts'
import type { InteractionApi, WindowMessage } from '../shared/interaction'

import { createPreloadIpc } from './ipc'
import './theme'

const ipc = createPreloadIpc()

const api: DesktopApi = {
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
  listJobs() {
    return ipc.invoke('jobs:list')
  },
  listLogs() {
    return ipc.invoke('logs:list')
  },
  listPrinters() {
    return ipc.invoke('printers:list')
  },
  onPairingApproval(listener) {
    return ipc.subscribe<null | PairingApproval>('pairing:approval', listener)
  },
  onPrinterSelection(listener) {
    return ipc.subscribe<null | PrinterSelection>(
      'printers:selection',
      listener,
    )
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
  serverInfo() {
    return ipc.invoke('server:info')
  },
  submit(request) {
    return ipc.invoke('jobs:submit', request)
  },
}

contextBridge.exposeInMainWorld('desktop', api)

const interaction: InteractionApi = {
  dialog: {
    async alert(options) {
      await ipc.invoke('dialog:open', {
        ...options,
        id: crypto.randomUUID(),
        kind: 'notice',
      })
    },
    async confirm(options) {
      const result = await ipc.invoke('dialog:open', {
        ...options,
        cancelLabel: options.cancelLabel ?? '取消',
        id: crypto.randomUUID(),
        kind: 'notice',
      })
      return result === true
    },
    dismiss(id) {
      return ipc.invoke('dialog:dismiss', id)
    },
    open(request) {
      return ipc.invoke('dialog:open', request)
    },
    async prompt(options) {
      const result = await ipc.invoke('dialog:open', {
        ...options,
        id: crypto.randomUUID(),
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
      return ipc.invoke('window:manage', { action: 'close', id })
    },
    closeAll() {
      return ipc.invoke('window:manage', { action: 'closeAll' })
    },
    destroy(id) {
      return ipc.invoke('window:manage', { action: 'destroy', id })
    },
    focus(id) {
      return ipc.invoke('window:manage', { action: 'focus', id })
    },
    get(id) {
      return ipc.invoke('window:manage', { action: 'get', id })
    },
    getAll() {
      return ipc.invoke('window:manage', { action: 'getAll' })
    },
    getShellState() {
      return ipc.invoke('window:state')
    },
    hide(id) {
      return ipc.invoke('window:manage', { action: 'hide', id })
    },
    onCloseRequested(listener) {
      return ipc.subscribe('window:close-requested', listener)
    },
    onMessage(listener) {
      return ipc.subscribe<WindowMessage>('window:message', listener)
    },
    onState(listener) {
      return ipc.subscribe<boolean>('window:state', listener)
    },
    open(options) {
      return ipc.invoke('window:manage', { action: 'open', options })
    },
    send(id, data) {
      return ipc.invoke('window:manage', { action: 'send', data, id })
    },
    show(id) {
      return ipc.invoke('window:manage', { action: 'show', id })
    },
  },
}
contextBridge.exposeInMainWorld('interaction', interaction)

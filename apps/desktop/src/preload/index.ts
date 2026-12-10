import { contextBridge, webUtils } from 'electron'

import type { DesktopApi } from '../shared/contracts'
import type { InteractionApi } from '../shared/interaction'

import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()
installPreloadTheme('workspace')

const api: DesktopApi = {
  actOnJob(action, id) {
    return ipc.invoke('jobs:action', { action, id })
  },
  clearJobHistory(range) {
    return ipc.invoke('jobs:clear-history', range)
  },
  clearLogs() {
    return ipc.invoke('logs:clear')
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
  deleteGeneratedTlsCertificates() {
    return ipc.invoke('server:delete-generated-tls-certificates')
  },
  editJob(id, update) {
    return ipc.invoke('jobs:edit', { id, update })
  },
  generateTlsCertificate() {
    return ipc.invoke('server:generate-tls-certificate')
  },
  getGeneralPreferences() {
    return ipc.invoke('preference:get-general')
  },
  getJobArtifact(id, attemptId) {
    return ipc.invoke('jobs:artifact', { attemptId, id })
  },
  getJobDetail(id) {
    return ipc.invoke('jobs:detail', id)
  },
  getJobStatistics(query) {
    return ipc.invoke('jobs:statistics', query)
  },
  getPairingApproval() {
    return ipc.invoke('pairing:approval')
  },
  getPrinterSelection() {
    return ipc.invoke('printers:selection')
  },
  getPrinterSettings() {
    return ipc.invoke('printers:settings')
  },
  getPrintPreferences() {
    return ipc.invoke('preference:get-print')
  },
  getTheme() {
    return ipc.invoke('preference:get-theme')
  },
  listJobs() {
    return ipc.invoke('jobs:list')
  },
  listLogs(date) {
    return ipc.invoke('logs:list', date)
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
  onThemeChanged(listener) {
    return ipc.subscribe('preference:theme-changed', listener)
  },
  openGeneratedTlsLocation(location) {
    return ipc.invoke('server:open-generated-tls-location', location)
  },
  openLogDirectory() {
    return ipc.invoke('logs:open-directory')
  },
  pathForFile(file) {
    return webUtils.getPathForFile(file)
  },
  print(document, input) {
    return ipc.invoke('print:open', { document, input })
  },
  reconnect() {
    return ipc.invoke('server:reconnect')
  },
  removeJob(id) {
    return ipc.invoke('jobs:remove', id)
  },
  reorderJob(id, target) {
    return ipc.invoke('jobs:reorder', { id, target })
  },
  reprintJob(action, id, overrides) {
    return ipc.invoke('jobs:reprint', { action, id, overrides })
  },
  resetData(request) {
    return ipc.invoke('system:reset-data', request)
  },
  revokeTrust(id) {
    return ipc.invoke('pairing:revoke', id)
  },
  selectLogDirectory() {
    return ipc.invoke('logs:select-directory')
  },
  selectTlsFile() {
    return ipc.invoke('server:select-tls-file')
  },
  serverInfo() {
    return ipc.invoke('server:info')
  },
  setGeneralPreferences(value) {
    return ipc.invoke('preference:set-general', value)
  },
  setPrinterSettings(change) {
    return ipc.invoke('printers:set-settings', change)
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
  testListener(address) {
    return ipc.invoke('server:test-listener', address)
  },
  updates: {
    decide(id, approved) {
      return ipc.invoke('update:decide', { approved, id })
    },
    dismiss(id) {
      return ipc.invoke('update:dismiss', id)
    },
    install(id) {
      return ipc.invoke('update:install', id)
    },
    onChanged(listener) {
      return ipc.subscribe('update:changed', listener)
    },
    state() {
      return ipc.invoke('update:state')
    },
  },
}

contextBridge.exposeInMainWorld('desktop', api)

const interaction: InteractionApi = {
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
    onHidden(listener) {
      return ipc.subscribe('window:hidden', listener)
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

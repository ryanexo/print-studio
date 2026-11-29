import { contextBridge } from 'electron'

import type { InteractionPageApi } from '../shared/interaction'

import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()
installPreloadTheme('page')

const titlePrefix = '--desktop-window-title='
const titleArgument = process.argv.find((argument) =>
  argument.startsWith(titlePrefix),
)
const api: InteractionPageApi = {
  action(action) {
    return ipc.invoke('window:page-action', action)
  },
  chrome: {
    maximizable: !process.argv.includes('--desktop-window-maximizable=false'),
    title: titleArgument
      ? decodeURIComponent(titleArgument.slice(titlePrefix.length))
      : '',
  },
  getData() {
    return ipc.invoke('window:page-data')
  },
  onData(listener) {
    return ipc.subscribe('window:data', listener)
  },
  onMessage(listener) {
    return ipc.subscribe('window:message', listener)
  },
  onState(listener) {
    return ipc.subscribe('window:page-state', listener)
  },
  print(document, input) {
    return ipc.invoke('print:open-page', { document, input })
  },
  send(id, data) {
    return ipc.invoke('window:page-send', { data, id })
  },
}

contextBridge.exposeInMainWorld('interactionPage', api)

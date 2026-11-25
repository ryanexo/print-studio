import { contextBridge } from 'electron'

import type { DesktopDialogApi } from '../shared/contracts'

import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()

installPreloadTheme('dialog', (theme) => ipc.send('dialog:theme', theme))

const api: DesktopDialogApi = {
  complete(result) {
    ipc.send('dialog:complete', result)
  },
  getRequest() {
    return ipc.invoke('dialog:request')
  },
}

contextBridge.exposeInMainWorld('desktopDialog', api)

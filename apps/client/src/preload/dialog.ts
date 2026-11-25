import { contextBridge } from 'electron'

import type { DesktopDialogApi } from '../shared/contracts'

import { installDesktopTheme } from '../renderer/desktop-theme'
import { createPreloadIpc } from './ipc'

const ipc = createPreloadIpc()

function installTheme(): void {
  installDesktopTheme(window, (theme) => ipc.send('dialog:theme', theme))
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', installTheme, { once: true })
} else {
  installTheme()
}

const api: DesktopDialogApi = {
  complete(result) {
    ipc.send('dialog:complete', result)
  },
  getRequest() {
    return ipc.invoke('dialog:request')
  },
}

contextBridge.exposeInMainWorld('desktopDialog', api)

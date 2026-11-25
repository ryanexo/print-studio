import { contextBridge } from 'electron'
import { createApp, reactive } from 'vue'

import type { InteractionPageApi } from '../shared/interaction'

import { desktopI18n } from '../renderer/locales/runtime'
import WindowTitlebar from '../renderer/ui/window-titlebar.vue'
import { createPreloadIpc } from './ipc'
import { installPreloadTheme } from './theme'

const ipc = createPreloadIpc()
installPreloadTheme('page')
const api: InteractionPageApi = {
  getData() {
    return ipc.invoke('window:page-data')
  },
  onData(listener) {
    return ipc.subscribe('window:data', listener)
  },
  onMessage(listener) {
    return ipc.subscribe('window:message', listener)
  },
  send(id, data) {
    return ipc.invoke('window:page-send', { data, id })
  },
}

contextBridge.exposeInMainWorld('interactionPage', api)

document.addEventListener(
  'DOMContentLoaded',
  () => {
    const stylesheet = document.createElement('link')
    stylesheet.rel = 'stylesheet'
    const stylesheetArgument = process.argv.find((argument) =>
      argument.startsWith('--desktop-theme-url='),
    )
    if (!stylesheetArgument) {
      throw new Error('Desktop theme stylesheet is unavailable')
    }
    stylesheet.href = stylesheetArgument.slice('--desktop-theme-url='.length)
    document.head.append(stylesheet)
    const style = document.createElement('style')
    style.textContent =
      'body { box-sizing: border-box; padding-top: 48px !important; } .window-titlebar { position: fixed; inset: 0 0 auto; z-index: 2147483647; color: var(--color-ink); font: 13px/1.5 "Segoe UI", "Microsoft YaHei", sans-serif; } .window-titlebar button { cursor: pointer; }'
    document.head.append(style)
    const container = document.createElement('div')
    document.body.prepend(container)
    const maximizable = !process.argv.includes(
      '--desktop-window-maximizable=false',
    )
    const titleArgument = process.argv.find((argument) =>
      argument.startsWith('--desktop-window-title='),
    )
    const title = titleArgument
      ? decodeURIComponent(
          titleArgument.slice('--desktop-window-title='.length),
        )
      : ''
    const titlebarProps = reactive({
      maximizable,
      maximized: false,
      onClose: () => void ipc.invoke('window:page-action', 'close'),
      onMaximize: () => void ipc.invoke('window:page-action', 'maximize'),
      onMinimize: () => void ipc.invoke('window:page-action', 'minimize'),
      title: title || document.title,
    })
    ipc.subscribe('window:page-state', (value) => {
      titlebarProps.maximized = value
    })
    createApp(WindowTitlebar, titlebarProps).use(desktopI18n).mount(container)
  },
  { once: true },
)

import { app, BrowserWindow, dialog, Menu, session } from 'electron'
import { readFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { MenuAction } from '../shared/contracts'

/** 管理桌面宿主窗口及原生菜单。 */
export function createDesktopWindow(root: string, mainFile: string) {
  let mainWindow: BrowserWindow | undefined

  const uiDirectory = `${resolve(root, 'dist', 'ui')}${sep}`.toLowerCase()
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    let bundledFile = false
    if (details.url.startsWith('file:')) {
      try {
        const path = resolve(fileURLToPath(details.url)).toLowerCase()
        bundledFile =
          !['image', 'media', 'xhr'].includes(details.resourceType) &&
          path.startsWith(uiDirectory)
      } catch {
        bundledFile = false
      }
    }
    const allowed =
      bundledFile ||
      details.url.startsWith('devtools:') ||
      details.url.startsWith('data:') ||
      details.url.startsWith('blob:') ||
      details.url.startsWith('about:')
    callback({ cancel: !allowed })
  })

  function action(name: MenuAction): void {
    mainWindow?.show()
    mainWindow?.focus()
    mainWindow?.webContents.send('menu:action', name)
  }

  function installMenu(): void {
    const recent: Electron.MenuItemConstructorOptions[] = (
      app.getRecentDocuments?.() ?? []
    ).map((path) => {
      return {
        click: () => {
          void readFile(path, 'utf8')
            .then((content) => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('document:opened', content)
              }
            })
            .catch((error: unknown) =>
              dialog.showErrorBox('打开模板失败', String(error)),
            )
        },
        label: path,
      }
    })
    const template: Electron.MenuItemConstructorOptions[] = [
      {
        label: '文件',
        submenu: [
          { click: () => action('designer'), label: '打开设计器' },
          { click: () => action('open'), label: '打开模板' },
          {
            label: '最近',
            submenu: recent.length
              ? recent
              : [{ enabled: false, label: '暂无最近模板' }],
          },
          { type: 'separator' },
          { label: '退出', role: 'quit' },
        ],
      },
      {
        label: '打印',
        submenu: [
          { click: () => action('jobs'), label: '打印任务' },
          { click: () => action('queue'), label: '打印队列' },
          { click: () => action('history'), label: '打印历史' },
          { click: () => action('test-page'), label: '打印测试页' },
          { click: () => action('print-settings'), label: '打印设置' },
        ],
      },
      {
        label: '连接',
        submenu: [
          { click: () => action('connection'), label: '连接 Web 平台' },
          { click: () => action('connection'), label: '连接状态' },
          { click: () => action('reconnect'), label: '重新连接' },
          { click: () => action('pairing'), label: '设备配对' },
          { click: () => action('configuration'), label: '连接配置' },
        ],
      },
      { click: () => action('printers'), label: '打印机' },
    ]
    if (!app.isPackaged || process.env.PRINT_STUDIO_DEVELOPER === '1') {
      template.push({
        label: '工具',
        submenu: [
          { click: () => action('connection'), label: '通信调试' },
          {
            click: () => action('logs'),
            label: '日志查看',
          },
          {
            click: () => mainWindow?.webContents.openDevTools(),
            label: '开发者工具',
          },
        ],
      })
    }
    template.push({
      label: '帮助',
      submenu: [
        {
          click: () => {
            void dialog.showMessageBox({
              message: `Print Studio ${app.getVersion()}`,
            })
          },
          label: '版本信息',
        },
        {
          click: () => {
            void dialog.showMessageBox({
              message: '当前版本请通过发布渠道更新。',
            })
          },
          label: '更新',
        },
        {
          click: () => {
            void dialog.showMessageBox({
              message: `Print Studio ${app.getVersion()}\n桌面打印客户端`,
            })
          },
          label: '关于',
        },
      ],
    })
    Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  }

  function openWindow(): void {
    const window = new BrowserWindow({
      height: 900,
      minHeight: 600,
      minWidth: 960,
      title: 'Print Studio',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        preload: join(root, 'dist', 'preload.cjs'),
        sandbox: true,
      },
      width: 1440,
    })
    window.webContents.setWindowOpenHandler(() => {
      return { action: 'deny' }
    })
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    mainWindow = window
    window.on('closed', () => {
      mainWindow = undefined
    })
    window.on('focus', installMenu)
    installMenu()
    void window.loadFile(mainFile).catch((error: unknown) => {
      if (!window.isDestroyed()) {
        dialog.showErrorBox('打开客户端失败', String(error))
      }
    })
  }

  return {
    focus() {
      if (mainWindow?.isMinimized()) {
        mainWindow.restore()
      }
      mainWindow?.show()
      mainWindow?.focus()
    },
    get: () => mainWindow,
    open: openWindow,
    updateMenu: installMenu,
  }
}

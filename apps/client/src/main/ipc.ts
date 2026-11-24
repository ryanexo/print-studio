import type { BrowserWindow } from 'electron'

import { app, dialog, ipcMain } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import type { createJobQueue, PrintExecutor } from './core/queue'
import type { manageConnection } from './services/connection'
import type { createDiagnosticLog } from './services/diagnostics'
import type { createPrinterSelection } from './services/printer-selection'

const OWNER = 'desktop'

/** 将受限的桌面宿主操作绑定到主窗口的 IPC 请求。 */
export function registerDesktopIpc(options: {
  connection: Awaited<ReturnType<typeof manageConnection>>
  diagnostics: ReturnType<typeof createDiagnosticLog>
  executor: PrintExecutor
  getWindow: () => BrowserWindow | undefined
  mainFile: string
  onRecentChanged: () => void
  printerSelection: ReturnType<typeof createPrinterSelection>
  queue: ReturnType<typeof createJobQueue>
}): void {
  const { connection, diagnostics, executor, queue } = options
  const senderUrl = pathToFileURL(options.mainFile).href

  function handle(channel: string, action: (value: unknown) => unknown): void {
    ipcMain.handle(channel, (event, value: unknown) => {
      const window = options.getWindow()
      if (
        !window ||
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame ||
        event.senderFrame.url !== senderUrl
      ) {
        throw new Error('Unauthorized desktop request')
      }
      return action(value)
    })
  }

  handle('server:info', connection.info)
  handle('server:configure', connection.configure)
  handle('server:reconnect', connection.reconnect)
  handle('pairing:create', connection.createPairing)
  handle('pairing:revoke', (id) => {
    if (typeof id !== 'string') {
      throw new Error('Invalid trust ID')
    }
    connection.revoke(id)
  })
  handle('printers:list', executor.listPrinters)
  handle('printers:selection', options.printerSelection.current)
  handle('printers:selection:complete', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('name' in value) ||
      (value.name !== null && typeof value.name !== 'string')
    ) {
      throw new Error('Invalid printer selection')
    }
    return options.printerSelection.complete(value.id, value.name)
  })
  handle('jobs:list', () => queue.list())
  handle('logs:list', diagnostics.list)
  handle('jobs:remove', (id) => typeof id === 'string' && queue.remove(id))
  handle('jobs:submit', (request) => queue.submit(OWNER, request))
  handle('document:open', async () => {
    const result = await dialog.showOpenDialog({
      filters: [{ extensions: ['json'], name: 'Print Studio JSON' }],
      properties: ['openFile'],
    })
    if (result.canceled || !result.filePaths[0]) {
      return null
    }
    const content = await readFile(result.filePaths[0], 'utf8')
    app.addRecentDocument?.(result.filePaths[0])
    options.onRecentChanged()
    return content
  })
  handle('document:save', async (document: unknown) => {
    if (
      typeof document !== 'string' ||
      Buffer.byteLength(document) > 5 * 1024 * 1024
    ) {
      throw new Error('Invalid document')
    }
    const result = await dialog.showSaveDialog({
      defaultPath: 'template.json',
      filters: [{ extensions: ['json'], name: 'Print Studio JSON' }],
    })
    if (result.canceled || !result.filePath) {
      return false
    }
    await writeFile(result.filePath, document, 'utf8')
    app.addRecentDocument?.(result.filePath)
    options.onRecentChanged()
    return true
  })
}

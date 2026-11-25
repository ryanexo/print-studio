import type { BrowserWindow } from 'electron'

import { isRecord } from '@printstack/print-protocol'
import { session } from 'electron'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { v7 as uuidv7 } from 'uuid'

import type { PrinterInfo, PrintRequest } from '@/shared/contracts'

import type { PrintExecutor } from '../core/queue'

import { PrintCanceledError, PrintPreparationError } from '../core/queue'
import { createWindowManager } from '../interaction/window-manager'
import { getDefaultPrinter } from './default-printer'

/** 创建基于 Electron 和系统打印队列的打印执行器。 */
export function createElectronExecutor(
  renderFile: string,
  onError: (error: unknown) => void = console.error,
  windows: ReturnType<typeof createWindowManager> = createWindowManager(
    resolve(dirname(renderFile), '..', '..'),
  ),
): PrintExecutor & { dispose(): void } {
  const partition = 'print-renderer'
  const isolatedSession = session.fromPartition(partition)
  isolatedSession.webRequest.onBeforeRequest((details, callback) => {
    let bundledFile = false
    if (details.url.startsWith('file:')) {
      try {
        const path = resolve(fileURLToPath(details.url)).toLowerCase()
        const directory = `${resolve(dirname(renderFile))}${sep}`.toLowerCase()
        bundledFile =
          details.resourceType !== 'image' &&
          details.resourceType !== 'xhr' &&
          details.resourceType !== 'media' &&
          path.startsWith(directory)
      } catch {
        bundledFile = false
      }
    }
    const allowed =
      bundledFile ||
      details.url.startsWith('data:') ||
      details.url.startsWith('blob:')
    callback({ cancel: !allowed })
  })

  function createWindow(
    role: 'print-output' | 'print-render' | 'printer-enumeration',
  ): BrowserWindow {
    const window = windows.create({
      id: `print:${uuidv7()}`,
      role,
      show: false,
    })
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    return window
  }

  async function listPrinters(): Promise<PrinterInfo[]> {
    const window = createWindow('printer-enumeration')
    try {
      const [printers, defaultPrinter] = await Promise.all([
        window.webContents.getPrintersAsync(),
        getDefaultPrinter().catch((error: unknown) => {
          onError(error)
          return undefined
        }),
      ])
      return printers.map((printer) => {
        return {
          description: printer.description,
          displayName: printer.displayName,
          isDefault: printer.name === defaultPrinter,
          name: printer.name,
        }
      })
    } finally {
      window.destroy()
    }
  }

  async function prepare(request: PrintRequest) {
    const window = createWindow('print-render')
    try {
      await withTimeout(
        window.loadFile(renderFile),
        60000,
        'Renderer load timed out',
      )
      const payload = Buffer.from(
        JSON.stringify({
          document: request.document,
          input: request.input,
        }),
      ).toString('base64')
      const expression = `(() => { const bytes = Uint8Array.from(atob('${payload}'), c => c.charCodeAt(0)); const value = JSON.parse(new TextDecoder().decode(bytes)); return window.renderPrintDocument(value.document, value.input) })()`
      const result: unknown = await withTimeout(
        window.webContents.executeJavaScript(expression),
        60000,
        'Rendering timed out',
      )
      if (
        !isRecord(result) ||
        typeof result.content !== 'string' ||
        !Array.isArray(result.warnings) ||
        !result.warnings.every(
          (warning: unknown) => typeof warning === 'string',
        )
      ) {
        throw new Error('Invalid renderer result')
      }
      return {
        content: result.content,
        warnings: result.warnings,
      }
    } finally {
      window.destroy()
    }
  }

  async function submit(content: string, request: PrintRequest): Promise<void> {
    if (!isRecord(request.document) || !Array.isArray(request.document.pages)) {
      throw new PrintPreparationError('Invalid document page size')
    }
    const sizes = request.document.pages.map((page: unknown) => {
      if (!isRecord(page)) {
        throw new PrintPreparationError('Invalid document page size')
      }
      const layout = page
      if (
        typeof layout.width !== 'number' ||
        typeof layout.height !== 'number'
      ) {
        throw new PrintPreparationError('Invalid document page size')
      }
      if (
        layout.width < 10 ||
        layout.width > 2000 ||
        layout.height < 10 ||
        layout.height > 2000
      ) {
        throw new PrintPreparationError('Unsupported document page size')
      }
      return {
        height: Math.round(layout.height * 1000),
        width: Math.round(layout.width * 1000),
      }
    })
    const pageSize = sizes[0]
    if (
      !pageSize ||
      sizes.some(
        (size) =>
          size.width !== pageSize.width || size.height !== pageSize.height,
      )
    ) {
      throw new PrintPreparationError(
        'Mixed page sizes require separate print jobs',
      )
    }
    const window = createWindow('print-output')
    try {
      try {
        await withTimeout(
          window.loadURL(
            `data:text/html;charset=utf-8,${encodeURIComponent(content)}`,
          ),
          60000,
          'Print page load timed out',
        )
      } catch (error) {
        throw new PrintPreparationError(
          error instanceof Error ? error.message : 'Print page failed to load',
        )
      }
      await new Promise<void>((resolve, reject) => {
        let settled = false
        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true
            reject(new Error('System print request timed out'))
          }
        }, 30000)
        try {
          window.webContents.print(
            {
              copies: request.copies,
              deviceName: request.printerName,
              margins: { marginType: 'none' },
              pageSize,
              printBackground: true,
              silent: true,
            },
            (success, failureReason) => {
              if (settled) {
                return
              }
              settled = true
              clearTimeout(timeout)
              if (success) {
                resolve()
              } else if (
                (failureReason ?? '').trim().toLowerCase() ===
                'print job canceled'
              ) {
                reject(new PrintCanceledError(failureReason))
              } else {
                reject(
                  new Error(failureReason || 'System print request failed'),
                )
              }
            },
          )
        } catch (error) {
          settled = true
          clearTimeout(timeout)
          reject(error)
        }
      })
    } finally {
      window.destroy()
    }
  }

  return {
    dispose() {
      isolatedSession.webRequest.onBeforeRequest(null)
    },
    listPrinters,
    prepare,
    submit,
  }
}

async function withTimeout<T>(
  operation: Promise<T>,
  milliseconds: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds)
      }),
    ])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

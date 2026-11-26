import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PrintRequest } from '../shared/contracts'

import { PrintCanceledError, PrintPreparationError } from '../main/core/queue'
import { createElectronExecutor as createExecutor } from '../main/infrastructure/executor/electron-executor'
import { createWindowManager } from '../main/interaction/window-manager'

/** 为执行器测试提供同一套受管窗口适配。 */
function createElectronExecutor(
  renderFile: string,
  onError?: Parameters<typeof createExecutor>[1],
  windows = createWindowManager(process.cwd()),
  options?: Parameters<typeof createExecutor>[3],
) {
  return createExecutor(renderFile, onError, windows, options)
}

const mocks = vi.hoisted(() => {
  return {
    destroy: vi.fn(),
    executeJavaScript: vi.fn(),
    getDefaultPrinter: vi.fn(),
    getPrinters: vi.fn(),
    loadFile: vi.fn(),
    loadURL: vi.fn(),
    pdfReady: true,
    print: vi.fn(),
    windows: 0,
  }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class {
      handlers = new Map<string, (() => void)[]>()
      loadFile = mocks.loadFile
      webContents = Object.assign(new EventEmitter(), {
        executeJavaScript: mocks.executeJavaScript,
        getPrintersAsync: mocks.getPrinters,
        print: mocks.print,
        setWindowOpenHandler() {},
      })

      constructor() {
        mocks.windows += 1
      }

      destroy() {
        mocks.destroy()
        for (const handler of this.handlers.get('closed') ?? []) {
          handler()
        }
      }

      isDestroyed() {
        return false
      }

      async loadURL(url: string) {
        await mocks.loadURL(url)
        if (mocks.pdfReady && url.startsWith('data:application/pdf;')) {
          this.webContents.emit('-pdf-ready-to-print')
        }
      }

      on(event: string, handler: () => void) {
        const listeners = this.handlers.get(event) ?? []
        listeners.push(handler)
        this.handlers.set(event, listeners)
      }
    },
    session: {
      fromPartition() {
        return { webRequest: { onBeforeRequest() {} } }
      },
    },
  }
})

vi.mock('../main/infrastructure/executor/default-printer', () => {
  return { getDefaultPrinter: mocks.getDefaultPrinter }
})

function printRequest(): {
  copies: number
  document: { pages: { height: number; width: number }[] }
  idempotencyKey: string
  input: Record<string, never>
  printerName: string
} {
  return {
    copies: 1,
    document: { pages: [{ height: 297, width: 210 }] },
    idempotencyKey: 'order-1',
    input: {},
    printerName: 'office',
  }
}

describe('Electron printer enumeration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.windows = 0
    mocks.getPrinters.mockResolvedValue([
      { description: '', displayName: 'Office', name: 'office' },
    ])
    mocks.loadURL.mockResolvedValue(undefined)
    mocks.loadFile.mockResolvedValue(undefined)
    mocks.pdfReady = true
  })

  it('marks the system default printer', async () => {
    mocks.getDefaultPrinter.mockResolvedValue('office')
    const executor = createElectronExecutor('render.html')
    await expect(executor.listPrinters()).resolves.toEqual([
      {
        description: '',
        displayName: 'Office',
        isDefault: true,
        name: 'office',
      },
    ])
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })

  it('trusts a unique Electron default flag without the system query', async () => {
    mocks.getPrinters.mockResolvedValue([
      {
        description: '',
        displayName: 'Office',
        isDefault: true,
        name: 'office',
      },
      { description: '', displayName: 'Home', name: 'home' },
    ])
    const executor = createElectronExecutor('render.html')
    await expect(executor.listPrinters()).resolves.toEqual([
      {
        description: '',
        displayName: 'Office',
        isDefault: true,
        name: 'office',
      },
      {
        description: '',
        displayName: 'Home',
        isDefault: false,
        name: 'home',
      },
    ])
    expect(mocks.getDefaultPrinter).not.toHaveBeenCalled()
  })

  it('falls back to the system default when Electron flags are ambiguous', async () => {
    mocks.getPrinters.mockResolvedValue([
      { description: '', displayName: 'First', name: 'first' },
      { description: '', displayName: 'Second', name: 'second' },
    ])
    mocks.getDefaultPrinter.mockResolvedValue('second')
    const executor = createElectronExecutor('render.html')
    const printers = await executor.listPrinters()
    expect(printers.find((printer) => printer.name === 'second')).toMatchObject(
      { isDefault: true },
    )
    expect(printers.find((printer) => printer.name === 'first')).toMatchObject({
      isDefault: false,
    })
  })

  it('reuses the printer list within the cache window unless refreshed', async () => {
    mocks.getDefaultPrinter.mockResolvedValue('office')
    const executor = createElectronExecutor('render.html')
    await executor.listPrinters()
    await executor.listPrinters()
    expect(mocks.getPrinters).toHaveBeenCalledOnce()
    expect(mocks.getDefaultPrinter).toHaveBeenCalledOnce()
    const refreshed = await executor.listPrinters(true)
    expect(refreshed).toHaveLength(1)
    expect(mocks.getPrinters).toHaveBeenCalledTimes(2)
    // 返回的是隔离副本，修改结果不会影响缓存。
    const mutated = refreshed[0]
    if (mutated) {
      mutated.name = 'changed'
    }
    await expect(executor.listPrinters(true)).resolves.toEqual([
      {
        description: '',
        displayName: 'Office',
        isDefault: true,
        name: 'office',
      },
    ])
  })

  it('reports default detection failures and leaves printers available for selection', async () => {
    const failure = new Error('Default printer unavailable')
    const onError = vi.fn()
    mocks.getDefaultPrinter.mockRejectedValue(failure)
    const executor = createElectronExecutor('render.html', onError)
    await expect(executor.listPrinters()).resolves.toEqual([
      {
        description: '',
        displayName: 'Office',
        isDefault: false,
        name: 'office',
      },
    ])
    expect(onError).toHaveBeenCalledWith(failure)
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })

  it('classifies the Electron cancellation callback as a known cancellation', async () => {
    mocks.print.mockImplementation((_options, callback) => {
      callback(false, 'Print job canceled')
    })
    const executor = createElectronExecutor('render.html')
    await expect(
      executor.submit('<html></html>', printRequest()),
    ).rejects.toBeInstanceOf(PrintCanceledError)
  })

  it('reuses the render window across preparations and rebuilds after failures', async () => {
    mocks.executeJavaScript
      .mockResolvedValueOnce({ content: '<html>first</html>', warnings: [] })
      .mockResolvedValueOnce({ content: '<html>second</html>', warnings: [] })
      .mockRejectedValueOnce(new Error('Rendering timed out'))
      .mockResolvedValueOnce({ content: '<html>third</html>', warnings: [] })
    const executor = createElectronExecutor('render.html')
    await executor.prepare(printRequest())
    await executor.prepare(printRequest())
    expect(mocks.loadFile).toHaveBeenCalledOnce()
    expect(mocks.windows).toBe(1)

    await expect(executor.prepare(printRequest())).rejects.toThrow(
      'Rendering timed out',
    )
    expect(mocks.destroy).toHaveBeenCalledOnce()
    await executor.prepare(printRequest())
    expect(mocks.loadFile).toHaveBeenCalledTimes(2)
    expect(mocks.windows).toBe(2)
  })

  it('fails fast when the rendered content exceeds the size limit', async () => {
    mocks.executeJavaScript.mockResolvedValue({
      content: 'x'.repeat(64),
      warnings: [],
    })
    const executor = createElectronExecutor(
      'render.html',
      console.error,
      undefined,
      { maxRenderBytes: 16 },
    )
    await expect(executor.prepare(printRequest())).rejects.toBeInstanceOf(
      PrintPreparationError,
    )
    await expect(executor.prepare(printRequest())).rejects.toThrow(
      'Rendered print content exceeds the size limit',
    )
    // 超限后窗口被丢弃重建，加载再次发生。
    expect(mocks.loadFile).toHaveBeenCalledTimes(2)
  })

  it('rejects invalid timeout and size options', () => {
    expect(() =>
      createElectronExecutor('render.html', console.error, undefined, {
        renderTimeoutMs: 0,
      }),
    ).toThrow()
    expect(() =>
      createElectronExecutor('render.html', console.error, undefined, {
        maxRenderBytes: -1,
      }),
    ).toThrow()
  })

  it('applies the configured submit timeout', async () => {
    mocks.print.mockImplementation(() => {})
    let submitTimeoutMs = 30_000
    const executor = createElectronExecutor(
      'render.html',
      console.error,
      undefined,
      {
        readTiming() {
          return { submitTimeoutMs }
        },
      },
    )
    submitTimeoutMs = 20
    await expect(
      executor.submit('<html></html>', printRequest()),
    ).rejects.toThrow('System print request timed out')
    // 失败后输出窗口被丢弃重建。
    expect(mocks.destroy).toHaveBeenCalled()
  })

  it('passes print settings to the system request and validates ranges', async () => {
    let lastOptions: Record<string, unknown> | undefined
    mocks.print.mockImplementation((options, callback) => {
      lastOptions = options
      callback(true)
    })
    const executor = createElectronExecutor('render.html')
    const twoPages: PrintRequest = {
      ...printRequest(),
      document: {
        pages: [
          { height: 297, width: 210 },
          { height: 297, width: 210 },
        ],
      },
      options: {
        duplex: 'long-edge',
        pageRanges: [{ from: 1, to: 2 }],
        paperName: 'Letter',
        scaleFactor: 150,
      },
    }
    await executor.submit('<html></html>', twoPages)
    expect(lastOptions).toMatchObject({
      copies: 1,
      deviceName: 'office',
      duplexMode: 'longEdge',
      pageRanges: [{ from: 0, to: 1 }],
      pageSize: 'Letter',
      scaleFactor: 150,
    })

    await expect(
      executor.submit('<html></html>', {
        ...twoPages,
        options: {
          ...twoPages.options,
          pageRanges: [{ from: 1, to: 3 }],
        },
      }),
    ).rejects.toThrow('Page range exceeds the document pages')
  })

  it('prints direct html and pdf content without the render window', async () => {
    let lastOptions: Record<string, unknown> | undefined
    let lastUrl: string | undefined
    mocks.print.mockImplementation((options, callback) => {
      lastOptions = options
      callback(true)
    })
    mocks.loadURL.mockImplementation((url: string) => {
      lastUrl = url
      return Promise.resolve()
    })
    const executor = createElectronExecutor('render.html')
    const htmlRequest: PrintRequest = {
      content: {
        data: Buffer.from('<html>ok</html>', 'utf8').toString('base64'),
        type: 'html',
      },
      copies: 1,
      idempotencyKey: 'html-1',
      input: {},
      printerName: 'office',
    }
    const prepared = await executor.prepare(htmlRequest)
    expect(prepared).toEqual({ content: '<html>ok</html>', warnings: [] })
    expect(mocks.loadFile).not.toHaveBeenCalled()
    await executor.submit(prepared.content, htmlRequest)
    expect(lastUrl).toBe(
      `data:text/html;charset=utf-8,${encodeURIComponent('<html>ok</html>')}`,
    )
    expect(lastOptions).not.toHaveProperty('pageSize')
    expect(lastOptions).toMatchObject({
      deviceName: 'office',
      usePrinterDefaultPageSize: true,
    })

    const pdfRequest: PrintRequest = {
      content: {
        data: Buffer.from('%PDF-1.4', 'utf8').toString('base64'),
        type: 'pdf',
      },
      copies: 1,
      idempotencyKey: 'pdf-1',
      input: {},
      printerName: 'office',
    }
    const preparedPdf = await executor.prepare(pdfRequest)
    await executor.submit(preparedPdf.content, pdfRequest)
    expect(lastUrl).toBe('data:application/pdf;base64,JVBERi0xLjQ=')
  })

  it('does not print a PDF before the viewer is ready', async () => {
    mocks.pdfReady = false
    const executor = createElectronExecutor(
      'render.html',
      undefined,
      undefined,
      {
        renderTimeoutMs: 10,
      },
    )
    await expect(
      executor.submit('JVBERi0xLjQ=', {
        ...printRequest(),
        content: { data: 'JVBERi0xLjQ=', type: 'pdf' },
        document: undefined,
      }),
    ).rejects.toThrow('Print page load timed out')
    expect(mocks.print).not.toHaveBeenCalled()
  })

  it('fails fast when direct content exceeds the size limit or is empty', async () => {
    const executor = createElectronExecutor(
      'render.html',
      console.error,
      undefined,
      { maxRenderBytes: 8 },
    )
    const request: PrintRequest = {
      content: {
        data: Buffer.from('%PDF-over-limit', 'utf8').toString('base64'),
        type: 'pdf',
      },
      copies: 1,
      idempotencyKey: 'pdf-2',
      input: {},
      printerName: 'office',
    }
    await expect(executor.prepare(request)).rejects.toThrow(
      'Direct print content exceeds the size limit',
    )
    await expect(
      executor.prepare({
        ...request,
        content: { data: '', type: 'html' },
      }),
    ).rejects.toThrow('Direct print content is empty')
  })
})

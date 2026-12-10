import { EventEmitter } from 'node:events'
import { PDFDocument } from 'pdf-lib'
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
  options?: Omit<Parameters<typeof createExecutor>[3], 'preview'>,
) {
  return createExecutor(renderFile, onError, windows, {
    preview: vi.fn(),
    ...options,
  })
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
    pdfRequestFilter: vi.fn(),
    print: vi.fn(),
    printToPDF: vi.fn(),
    protocolHandle:
      vi.fn<
        (
          partition: string,
          scheme: string,
          handler: (request: Request) => Response,
        ) => void
      >(),
    protocolUnhandle: vi.fn(),
    rendererRequestFilter: vi.fn(),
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
        id: mocks.windows + 1,
        print: mocks.print,
        printToPDF: mocks.printToPDF,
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
        if (mocks.pdfReady && url.endsWith('/output.pdf')) {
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
      fromPartition(partition: string) {
        return {
          protocol: {
            handle(scheme: string, handler: (request: Request) => Response) {
              mocks.protocolHandle(partition, scheme, handler)
            },
            unhandle: (scheme: string) =>
              mocks.protocolUnhandle(partition, scheme),
          },
          webRequest: {
            onBeforeRequest:
              partition === 'print-pdf'
                ? mocks.pdfRequestFilter
                : mocks.rendererRequestFilter,
          },
        }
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

/** 生成实际 PDF 字节以验证分页和驱动参数。 */
async function pdfBytes(pages = 1): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  for (let index = 0; index < pages; index++) {
    pdf.addPage([612, 792])
  }
  return Buffer.from(await pdf.save())
}

/** 创建无需模板渲染的测试请求。 */
async function pdfRequest(pages = 1): Promise<PrintRequest> {
  const { document: _document, ...request } = printRequest()
  const bytes = await pdfBytes(pages)
  return {
    ...request,
    content: { data: bytes.toString('base64'), type: 'pdf' },
  }
}

describe('Electron printer enumeration', () => {
  beforeEach(async () => {
    vi.resetAllMocks()
    mocks.printToPDF.mockResolvedValue(await pdfBytes())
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

  it('shares concurrent printer refreshes and retries after enumeration fails', async () => {
    const executor = createElectronExecutor('render.html')
    mocks.getPrinters.mockRejectedValueOnce(
      new Error('enumeration unavailable'),
    )
    await expect(
      Promise.all([executor.listPrinters(true), executor.listPrinters(true)]),
    ).rejects.toThrow('enumeration unavailable')
    expect(mocks.getPrinters).toHaveBeenCalledOnce()
    const [first, second] = await Promise.all([
      executor.listPrinters(true),
      executor.listPrinters(true),
    ])
    expect(mocks.getPrinters).toHaveBeenCalledTimes(2)
    expect(first).toEqual(second)
    expect(first[0]).not.toBe(second[0])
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
    const request = await pdfRequest()
    const prepared = await executor.prepare(request)
    await expect(executor.submit(prepared, request)).rejects.toBeInstanceOf(
      PrintCanceledError,
    )
  })

  it('creates an isolated render window for each preparation', async () => {
    const layout = {
      pages: 1,
      sheet: { height: 792, width: 612 },
      warnings: [],
    }
    mocks.executeJavaScript
      .mockResolvedValueOnce({ ...layout, content: '<html>first</html>' })
      .mockResolvedValueOnce({ ...layout, content: '<html>second</html>' })
      .mockRejectedValueOnce(new Error('Rendering timed out'))
      .mockResolvedValueOnce({ ...layout, content: '<html>third</html>' })
    const executor = createElectronExecutor('render.html')
    await executor.prepare(printRequest())
    await executor.prepare(printRequest())
    expect(mocks.loadFile).toHaveBeenCalledTimes(2)
    expect(mocks.windows).toBe(2)
    expect(mocks.destroy).toHaveBeenCalledTimes(2)

    await expect(executor.prepare(printRequest())).rejects.toThrow(
      'Rendering timed out',
    )
    expect(mocks.destroy).toHaveBeenCalledTimes(3)
    await executor.prepare(printRequest())
    expect(mocks.loadFile).toHaveBeenCalledTimes(4)
    expect(mocks.windows).toBe(4)
    expect(mocks.destroy).toHaveBeenCalledTimes(4)
  })

  it('uses the current page limit and preserves the expanded page count', async () => {
    let maxPages = 2
    const executor = createElectronExecutor(
      'render.html',
      undefined,
      undefined,
      {
        readMaxPages: () => maxPages,
      },
    )
    mocks.executeJavaScript.mockResolvedValueOnce({
      error: 'page-limit',
      maxPages: 2,
      pages: 3,
    })
    await expect(executor.prepare(printRequest())).rejects.toMatchObject({
      maxPages: 2,
      message: 'Document has 3 pages; the limit is 2',
      pages: 3,
    })

    maxPages = 3
    mocks.executeJavaScript.mockResolvedValueOnce({
      content: '<html></html>',
      pages: 3,
      sheet: { height: 792, width: 612 },
      warnings: [],
    })
    await expect(executor.prepare(printRequest())).resolves.toMatchObject({
      pages: 3,
    })
  })

  it('fails fast when the rendered content exceeds the size limit', async () => {
    mocks.executeJavaScript.mockResolvedValue({
      content: 'x'.repeat(64),
      pages: 1,
      sheet: { height: 792, width: 612 },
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

  it('prints large vector HTML without embedding the document in a URL or converting it to PDF', async () => {
    const html = `<!doctype html><html><body><svg><text>${'条码'.repeat(400_000)}</text></svg></body></html>`
    let loadedUrl = ''
    mocks.loadURL.mockImplementation(async (url: string) => {
      loadedUrl = url
      expect(url).toMatch(
        /^https:\/\/[^.]+\.print-content\.invalid\/output\.html$/,
      )
      const handler = mocks.protocolHandle.mock.calls[0][2]
      const response = handler(new Request(url))
      expect(response.headers.get('content-type')).toBe(
        'text/html; charset=utf-8',
      )
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('content-length')).toBe(
        String(Buffer.byteLength(html)),
      )
      expect(await response.text()).toBe(html)
    })
    mocks.executeJavaScript.mockResolvedValue({
      content: html,
      pages: 1,
      sheet: { height: 792, width: 612 },
      warnings: [],
    })
    mocks.print.mockImplementation((_options, callback) => callback(true))
    const executor = createElectronExecutor('render.html')
    const request = printRequest()
    const prepared = await executor.prepare(request)
    expect(prepared).toMatchObject({ content: html, format: 'html', pages: 1 })
    await executor.submit(prepared, request)
    const handler = mocks.protocolHandle.mock.calls[0][2]
    expect(handler(new Request(loadedUrl)).status).toBe(404)
    expect(mocks.print).toHaveBeenCalledOnce()
    expect(mocks.printToPDF).not.toHaveBeenCalled()
    const artifact = executor.toArtifact?.(prepared)
    expect(artifact && JSON.parse(artifact.toString())).toMatchObject({
      format: 'html',
      html,
      pages: 1,
    })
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
    const request = await pdfRequest()
    const prepared = await executor.prepare(request)
    await expect(executor.submit(prepared, request)).rejects.toThrow(
      'System print request timed out',
    )
    const url = mocks.loadURL.mock.calls[0][0] as string
    const handler = mocks.protocolHandle.mock.calls[1][2]
    expect(handler(new Request(url)).status).toBe(404)
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })

  it('submits the selected and imposed PDF with the requested device parameters', async () => {
    mocks.print.mockImplementation((_options, callback) => callback(true))
    const executor = createElectronExecutor('render.html')
    const request: PrintRequest = {
      ...(await pdfRequest(4)),
      copies: 3,
      options: {
        duplex: 'long-edge',
        grayscale: true,
        orientation: 'landscape',
        pageParity: 'even',
        pageRanges: [{ from: 1, to: 3 }],
        paperName: 'Letter',
        scaling: { mode: 'custom', percent: 150 },
      },
    }
    const prepared = await executor.prepare(request)
    expect(prepared.pages).toBe(1)
    expect(prepared.sheet).toEqual({ height: 612, width: 792 })
    await executor.submit(prepared, request)
    expect(mocks.print).toHaveBeenCalledWith(
      expect.objectContaining({
        color: false,
        copies: 3,
        deviceName: 'office',
        duplexMode: 'longEdge',
        landscape: true,
        pageSize: { height: 279400, width: 215900 },
        silent: true,
      }),
      expect.any(Function),
    )

    await expect(
      executor.prepare({
        ...request,
        options: { pageRanges: [{ from: 1, to: 5 }] },
      }),
    ).rejects.toThrow('Page selection is empty or exceeds the document pages')
  })

  it('paginates direct HTML but does not re-render direct PDF', async () => {
    const executor = createElectronExecutor('render.html')
    const pdf = await pdfRequest()
    const html = '<html>ok</html>'
    mocks.loadURL.mockImplementation(async (url: string) => {
      const handler = mocks.protocolHandle.mock.calls[0][2]
      expect(await handler(new Request(url)).text()).toBe(html)
    })
    const htmlRequest: PrintRequest = {
      ...pdf,
      content: { data: Buffer.from(html).toString('base64'), type: 'html' },
    }
    await expect(executor.prepare(htmlRequest)).resolves.toMatchObject({
      pages: 1,
      warnings: [],
    })
    expect(mocks.loadURL).toHaveBeenCalledOnce()
    expect(mocks.printToPDF).toHaveBeenCalledWith(
      expect.objectContaining({ preferCSSPageSize: true }),
    )

    const prepared = await executor.prepare(pdf)
    expect(prepared.pages).toBe(1)
    expect(mocks.printToPDF).toHaveBeenCalledOnce()
    expect(mocks.loadFile).not.toHaveBeenCalled()
  })

  it('isolates concurrent PDF submissions and revokes each response when its job finishes', async () => {
    const callbacks: ((success: boolean) => void)[] = []
    mocks.print.mockImplementation((_options, callback) => {
      callbacks.push(callback)
    })
    const executor = createElectronExecutor('render.html')
    const request = await pdfRequest()
    const prepared = await executor.prepare(request)
    const filter = mocks.pdfRequestFilter.mock.calls[0][0]
    const handler = mocks.protocolHandle.mock.calls[1][2]
    const response = vi.fn()
    const first = executor.submit(prepared, request)
    const second = executor.submit(prepared, request)
    await vi.waitFor(() => expect(callbacks).toHaveLength(2))
    const [[url1], [url2]] = mocks.loadURL.mock.calls as [string][]
    expect(url1).not.toBe(url2)
    for (const [webContentsId, url] of [
      [1, url1],
      [2, url2],
    ] as const) {
      filter({ method: 'GET', url, webContentsId: 3 }, response)
      expect(response).toHaveBeenLastCalledWith({ cancel: true })
      filter({ method: 'POST', url, webContentsId }, response)
      expect(response).toHaveBeenLastCalledWith({ cancel: true })
      filter({ method: 'GET', url }, response)
      expect(response).toHaveBeenLastCalledWith({ cancel: true })
      filter({ method: 'GET', url, webContentsId }, response)
      expect(response).toHaveBeenLastCalledWith({ cancel: false })
      const payload = handler(new Request(url))
      expect(payload.headers.get('content-type')).toBe('application/pdf')
      expect(Buffer.from(await payload.arrayBuffer()).toString('base64')).toBe(
        prepared.content,
      )
      expect(handler(new Request(url, { method: 'POST' })).status).toBe(404)
      const rendererFilter = mocks.rendererRequestFilter.mock.calls[0][0]
      rendererFilter({ url }, response)
      expect(response).toHaveBeenLastCalledWith({ cancel: true })
    }
    filter({ url: 'https://example.invalid/unknown.pdf' }, response)
    expect(response).toHaveBeenLastCalledWith({ cancel: true })
    expect(
      handler(new Request('https://example.invalid/unknown.pdf')).status,
    ).toBe(404)
    callbacks[0](true)
    await first
    expect(handler(new Request(url1)).status).toBe(404)
    expect(handler(new Request(url2)).status).toBe(200)
    callbacks[1](true)
    await second
    expect(handler(new Request(url2)).status).toBe(404)
    expect(mocks.windows).toBe(2)
    expect(mocks.destroy).toHaveBeenCalledTimes(2)
    executor.dispose()
    expect(mocks.protocolUnhandle).toHaveBeenCalledWith('print-pdf', 'https')
    expect(mocks.protocolUnhandle).toHaveBeenCalledWith(
      'print-renderer',
      'https',
    )
  })

  it('rolls back both content handlers when the PDF request filter cannot be registered', () => {
    const cause = new Error('PDF request filter unavailable')
    mocks.pdfRequestFilter.mockImplementationOnce(() => {
      throw cause
    })
    expect(() => createElectronExecutor('render.html')).toThrow(cause)
    expect(mocks.protocolUnhandle.mock.calls).toEqual([
      ['print-pdf', 'https'],
      ['print-renderer', 'https'],
    ])
    expect(mocks.rendererRequestFilter).toHaveBeenLastCalledWith(null)
  })

  it('releases the HTML session even when releasing the PDF session fails', () => {
    const executor = createElectronExecutor('render.html')
    const cause = new Error('PDF content handler unavailable')
    mocks.protocolUnhandle.mockImplementationOnce(() => {
      throw cause
    })
    expect(() => executor.dispose()).toThrow(
      expect.objectContaining({ errors: [cause] }),
    )
    expect(mocks.pdfRequestFilter).toHaveBeenLastCalledWith(null)
    expect(mocks.rendererRequestFilter).toHaveBeenLastCalledWith(null)
    expect(mocks.protocolUnhandle.mock.calls).toEqual([
      ['print-pdf', 'https'],
      ['print-renderer', 'https'],
    ])
    executor.dispose()
    expect(mocks.protocolUnhandle).toHaveBeenCalledTimes(2)
  })

  it('marks an HTML load failure as preparation failure without invoking the printer', async () => {
    mocks.loadURL.mockRejectedValue(new Error('Output unavailable'))
    const executor = createElectronExecutor('render.html')
    await expect(
      executor.submit(
        {
          content: '<p>test</p>',
          format: 'html',
          pages: 1,
          sheet: { height: 792, width: 612 },
          warnings: [],
        },
        printRequest(),
      ),
    ).rejects.toThrow(PrintPreparationError)
    expect(mocks.print).not.toHaveBeenCalled()
    const url = mocks.loadURL.mock.calls[0][0] as string
    const handler = mocks.protocolHandle.mock.calls[0][2]
    expect(handler(new Request(url)).status).toBe(404)
  })

  it('does not create a pending render window after disposal', async () => {
    const executor = createElectronExecutor('render.html')
    const pending = executor.prepare(printRequest())
    executor.dispose()
    await expect(pending).rejects.toThrow('Print executor is disposed')
    expect(mocks.windows).toBe(0)
  })

  it('does not print a PDF before the viewer is ready', async () => {
    mocks.pdfReady = false
    const executor = createElectronExecutor(
      'render.html',
      undefined,
      undefined,
      { renderTimeoutMs: 10 },
    )
    const request = await pdfRequest()
    const prepared = await executor.prepare(request)
    await expect(executor.submit(prepared, request)).rejects.toThrow(
      'Print page load timed out',
    )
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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PrintCanceledError } from '../main/core/queue'
import { createElectronExecutor } from '../main/services/executor'

const mocks = vi.hoisted(() => {
  return {
    destroy: vi.fn(),
    getDefaultPrinter: vi.fn(),
    getPrinters: vi.fn(),
    loadURL: vi.fn(),
    print: vi.fn(),
  }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class {
      destroy = mocks.destroy
      loadURL = mocks.loadURL
      webContents = {
        getPrintersAsync: mocks.getPrinters,
        on() {},
        print: mocks.print,
        setWindowOpenHandler() {},
      }

      on() {}
    },
    session: {
      fromPartition() {
        return { webRequest: { onBeforeRequest() {} } }
      },
    },
  }
})

vi.mock('../main/services/default-printer', () => {
  return { getDefaultPrinter: mocks.getDefaultPrinter }
})

describe('Electron printer enumeration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getPrinters.mockResolvedValue([
      { description: '', displayName: 'Office', name: 'office' },
    ])
    mocks.loadURL.mockResolvedValue(undefined)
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
      executor.submit('<html></html>', {
        copies: 1,
        document: { pages: [{ height: 297, width: 210 }] },
        idempotencyKey: 'cancel',
        input: {},
        printerName: 'office',
      }),
    ).rejects.toBeInstanceOf(PrintCanceledError)
  })
})

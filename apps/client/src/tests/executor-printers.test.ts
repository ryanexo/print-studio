import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createElectronExecutor } from '../main/services/executor'

const mocks = vi.hoisted(() => {
  return {
    destroy: vi.fn(),
    getDefaultPrinter: vi.fn(),
    getPrinters: vi.fn(),
  }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class {
      destroy = mocks.destroy

      webContents = {
        getPrintersAsync: mocks.getPrinters,
        on() {},
        setWindowOpenHandler() {},
      }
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
})

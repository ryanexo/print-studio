import { describe, expect, it, vi } from 'vitest'

import { createWindowManager } from '../main/interaction/window-manager'

const mocks = vi.hoisted(() => {
  return { windows: new Map<string, { close: ReturnType<typeof vi.fn> }>() }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class {
      close = vi.fn()
      webContents = { setWindowOpenHandler() {} }

      constructor(options: { title?: string }) {
        mocks.windows.set(options.title ?? '', this)
      }

      isDestroyed() {
        return false
      }

      on() {}
    },
  }
})

describe('window manager', () => {
  it('limits bulk closing to windows selected by the caller', () => {
    const windows = createWindowManager('.')
    windows.create({ id: 'main', title: 'main', type: 'main' })
    windows.create({ id: 'client:page', title: 'page', type: 'page' })
    windows.create({ id: 'print:job', title: 'print', type: 'hidden' })

    windows.closeAll((id) => id === 'main' || id.startsWith('client:'))

    expect(mocks.windows.get('main')?.close).toHaveBeenCalledOnce()
    expect(mocks.windows.get('page')?.close).toHaveBeenCalledOnce()
    expect(mocks.windows.get('print')?.close).not.toHaveBeenCalled()
  })
})

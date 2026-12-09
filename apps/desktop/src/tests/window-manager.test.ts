import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

import { createWindowManager } from '../main/interaction/window-manager'
import { canReceiveWindowEvent } from '../main/interaction/window-registry'

const mocks = vi.hoisted(() => {
  return {
    windows: new Map<
      string,
      {
        close: ReturnType<typeof vi.fn>
        destroy: ReturnType<typeof vi.fn>
        webContents: { send: ReturnType<typeof vi.fn> }
      }
    >(),
  }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class extends EventEmitter {
      close = vi.fn()
      private cancelLoad?: (error: Error) => void
      destroy = vi.fn(() => {
        this.cancelLoad?.(new Error('Window destroyed'))
        this.emit('closed')
      })
      focus = vi.fn()
      isAlwaysOnTop = vi.fn(() => false)
      isFocused = vi.fn(() => false)
      isMinimized = vi.fn(() => true)
      moveTop = vi.fn()
      restore = vi.fn()
      setAlwaysOnTop = vi.fn()
      show = vi.fn()
      webContents = { on() {}, send: vi.fn(), setWindowOpenHandler() {} }

      constructor(options: { title?: string }) {
        super()
        mocks.windows.set(options.title ?? '', this)
      }

      isDestroyed() {
        return this.destroy.mock.calls.length > 0
      }

      loadFile() {
        return new Promise<void>((_resolve, reject) => {
          this.cancelLoad = reject
        })
      }
    },
  }
})

/** 模拟前台切换失败的 Windows 窗口。 */
function windowsAttentionFixture() {
  const platform = process.platform
  Object.defineProperty(process, 'platform', { value: 'win32' })
  vi.useFakeTimers()
  const windows = createWindowManager('.')
  const window = windows.create({ id: 'main', role: 'workspace' })
  return {
    restore() {
      Object.defineProperty(process, 'platform', { value: platform })
      vi.useRealTimers()
    },
    window,
    windows,
  }
}

describe('window manager', () => {
  it('temporarily sets a background Windows window on top when focus is denied', () => {
    const { restore, window, windows } = windowsAttentionFixture()
    try {
      windows.present('main', true)

      expect(window.restore).toHaveBeenCalledBefore(vi.mocked(window.show))
      expect(window.show).toHaveBeenCalledBefore(vi.mocked(window.moveTop))
      expect(window.moveTop).toHaveBeenCalledBefore(vi.mocked(window.focus))
      expect(window.setAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(true)

      vi.runAllTimers()
      expect(vi.mocked(window.setAlwaysOnTop).mock.calls).toEqual([
        [true],
        [false],
      ])
    } finally {
      restore()
    }
  })

  it.each(['hide', 'minimize', 'closed'] as const)(
    'cleans up the attention timer on %s',
    (event) => {
      const { restore, window, windows } = windowsAttentionFixture()
      try {
        windows.present('main', true)
        if (event === 'closed') {
          window.destroy()
          expect(window.setAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(true)
        } else {
          window.emit(event)
          expect(window.setAlwaysOnTop).toHaveBeenLastCalledWith(false)
        }
        expect(vi.getTimerCount()).toBe(0)
      } finally {
        restore()
      }
    },
  )

  it('does not change the topmost state for ordinary activations, successful focus or already pinned windows', () => {
    const { restore, window, windows } = windowsAttentionFixture()
    try {
      windows.present('main')
      expect(window.moveTop).not.toHaveBeenCalled()
      expect(window.setAlwaysOnTop).not.toHaveBeenCalled()

      vi.mocked(window.isFocused).mockReturnValueOnce(true)
      windows.present('main', true)
      expect(window.setAlwaysOnTop).not.toHaveBeenCalled()

      vi.mocked(window.isAlwaysOnTop).mockReturnValueOnce(true)
      windows.present('main', true)
      expect(window.setAlwaysOnTop).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      restore()
    }
  })

  it('limits bulk closing to windows selected by the caller', () => {
    const windows = createWindowManager('.')
    windows.create({ id: 'main', role: 'workspace', title: 'main' })
    windows.create({
      id: 'client:page',
      role: 'managed-page',
      title: 'page',
      type: 'page',
    })
    windows.create({ id: 'print:job', role: 'print-render', title: 'print' })

    windows.closeAll((id) => id === 'main' || id.startsWith('client:'))

    expect(mocks.windows.get('main')?.close).toHaveBeenCalledOnce()
    expect(mocks.windows.get('page')?.close).toHaveBeenCalledOnce()
    expect(mocks.windows.get('print')?.close).not.toHaveBeenCalled()
  })

  it('rejects unregistered pages before opening a native window', async () => {
    const windows = createWindowManager('.')
    await expect(
      windows.open({
        id: 'invalid',
        page: '../main.cjs' as 'render',
        type: 'page',
      }),
    ).rejects.toThrow('Invalid managed page')
    expect(mocks.windows.has('invalid')).toBe(false)
  })

  it('sends theme updates to UI windows without exposing them to print renderers', () => {
    const windows = createWindowManager('.')
    windows.create({ id: 'main', role: 'workspace', title: 'main' })
    windows.create({ id: 'print', role: 'print-render', title: 'print' })

    windows.broadcast('preference:theme-changed', 'dark')
    expect(mocks.windows.get('main')?.webContents.send).toHaveBeenCalledWith(
      'preference:theme-changed',
      'dark',
    )
    expect(mocks.windows.get('print')?.webContents.send).not.toHaveBeenCalled()
  })

  it('limits each window role to its declared event capabilities', () => {
    expect(canReceiveWindowEvent('managed-page', 'pairing:approval')).toBe(
      false,
    )
    expect(canReceiveWindowEvent('managed-page', 'window:message')).toBe(true)
    expect(canReceiveWindowEvent('print-preview', 'window:page-state')).toBe(
      true,
    )
    expect(canReceiveWindowEvent('print-preview', 'window:message')).toBe(false)
    expect(canReceiveWindowEvent('workspace', 'jobs:changed')).toBe(true)
  })

  it('refuses new windows after disposal', async () => {
    const windows = createWindowManager('.')
    await windows.dispose()
    expect(() => windows.create({ id: 'main', role: 'workspace' })).toThrow(
      'Window manager is disposed',
    )
    await expect(
      windows.open({ id: 'page', page: 'render', type: 'page' }),
    ).rejects.toThrow('Window manager is disposed')
  })

  it('destroys a loading managed window before waiting for its open request', async () => {
    const windows = createWindowManager('.')
    const opening = windows.open({
      id: 'client:loading',
      page: 'render',
      title: 'loading',
      type: 'page',
    })
    const rejected = expect(opening).rejects.toThrow('Window destroyed')

    const disposal = windows.dispose()
    expect(mocks.windows.get('loading')?.destroy).toHaveBeenCalledOnce()
    await disposal
    await rejected
    expect(windows.getAll()).toEqual([])
  })
})

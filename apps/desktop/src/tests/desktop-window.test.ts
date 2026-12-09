import { describe, expect, it, vi } from 'vitest'

import type { createWindowManager } from '../main/interaction/window-manager'

import { createDesktopWindow } from '../main/interaction/desktop-window'

vi.mock('electron', () => {
  return {
    app: { getVersion: () => '1.0.0', isPackaged: true },
    dialog: {},
    Menu: { setApplicationMenu() {} },
    session: { defaultSession: { webRequest: { onBeforeRequest() {} } } },
  }
})

describe('desktop window activation', () => {
  it('requests attention only when an available workspace needs user input', async () => {
    const present = vi.fn()
    const window = {
      isDestroyed: vi.fn(() => false),
      loadURL: vi.fn(async () => {}),
      on: vi.fn(),
      webContents: { on: vi.fn() },
    }
    const windows = {
      create: () => window,
      getBuiltinPageUrl: () => 'file:///workspace.html',
      present,
    } as unknown as ReturnType<typeof createWindowManager>
    const desktop = createDesktopWindow(
      '.',
      () => {},
      windows,
      () => false,
    )
    await desktop.open()

    desktop.focus()
    desktop.focusForAttention()

    expect(present.mock.calls).toEqual([
      ['main', false],
      ['main', true],
    ])
    window.isDestroyed.mockReturnValue(true)
    desktop.focusForAttention()
    expect(present).toHaveBeenCalledTimes(2)
    desktop.dispose()
  })
})

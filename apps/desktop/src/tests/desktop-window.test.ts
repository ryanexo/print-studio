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
  it('restores and raises the workspace for an approval without keeping it always on top', async () => {
    const calls: string[] = []
    const window = {
      focus: vi.fn(() => calls.push('focus')),
      isDestroyed: vi.fn(() => false),
      isMinimized: vi.fn(() => true),
      loadURL: vi.fn(async () => {}),
      moveTop: vi.fn(() => calls.push('moveTop')),
      on: vi.fn(),
      restore: vi.fn(() => calls.push('restore')),
      show: vi.fn(() => calls.push('show')),
      webContents: { on: vi.fn() },
    }
    const windows = {
      create: () => window,
      getBuiltinPageUrl: () => 'file:///workspace.html',
    } as unknown as ReturnType<typeof createWindowManager>
    const desktop = createDesktopWindow(
      '.',
      () => {},
      windows,
      () => false,
    )
    await desktop.open()

    desktop.focusForApproval()

    expect(calls).toEqual(['restore', 'show', 'moveTop', 'focus'])
    window.isDestroyed.mockReturnValue(true)
    desktop.focusForApproval()
    expect(calls).toHaveLength(4)
    desktop.dispose()
  })
})

import { describe, expect, it, vi } from 'vitest'

import { openPrinterPreferences } from '../main/infrastructure/executor/printer-preferences'

describe('printer preferences', () => {
  it('opens the selected Windows printer without passing its name through a shell', async () => {
    const run = vi.fn(async () => undefined)
    const name = '\\\\server\\Printer "A"'
    await openPrinterPreferences(name, 'win32', run, 'C:\\Windows')
    expect(run).toHaveBeenCalledExactlyOnceWith(
      'C:\\Windows\\System32\\rundll32.exe',
      ['C:\\Windows\\System32\\printui.dll,PrintUIEntry', '/e', '/n', name],
    )
  })

  it('reports unsupported platforms without launching a process', async () => {
    const run = vi.fn(async () => undefined)
    await expect(
      openPrinterPreferences('printer', 'linux', run),
    ).rejects.toThrow('unavailable')
    expect(run).not.toHaveBeenCalled()
  })
})

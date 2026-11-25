import { describe, expect, it, vi } from 'vitest'

import { getDefaultPrinter } from '../main/infrastructure/executor/default-printer'

describe('system default printer', () => {
  it('reads Windows printer names and recognizes an empty default', async () => {
    const run = vi.fn(async () => {
      return { stdout: '销售打印机\r\n' }
    })
    await expect(getDefaultPrinter('win32', run)).resolves.toBe('销售打印机')
    expect(run).toHaveBeenCalledWith(
      'powershell.exe',
      expect.any(Array),
      expect.objectContaining({ windowsHide: true }),
    )
    run.mockResolvedValueOnce({ stdout: '' })
    await expect(getDefaultPrinter('win32', run)).resolves.toBeUndefined()
  })

  it.each(['darwin', 'linux'] as const)(
    'reads CUPS defaults on %s and distinguishes missing defaults from failures',
    async (platform) => {
      const run = vi.fn(async () => {
        return { stdout: 'system default destination: office\n' }
      })
      await expect(getDefaultPrinter(platform, run)).resolves.toBe('office')
      run.mockRejectedValueOnce({
        code: 1,
        stderr: 'no system default destination',
      })
      await expect(getDefaultPrinter(platform, run)).resolves.toBeUndefined()
      const failure = new Error('lpstat unavailable')
      run.mockRejectedValueOnce(failure)
      await expect(getDefaultPrinter(platform, run)).rejects.toBe(failure)
    },
  )
})

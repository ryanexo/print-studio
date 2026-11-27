import { validate, version } from 'uuid'
import { describe, expect, it, vi } from 'vitest'

import { createPrinterSelection } from '../main/services/printer-selection'

const office = {
  description: '',
  displayName: 'Office',
  isDefault: false,
  name: 'office',
}
const pdf = {
  description: '',
  displayName: 'PDF',
  isDefault: false,
  name: 'pdf',
}

describe('desktop printer selection', () => {
  it('queues requests, validates the selected device and advances after cancellation', async () => {
    const publish = vi.fn()
    const activate = vi.fn()
    const selection = createPrinterSelection({
      activate,
      listPrinters: async () => [office, pdf],
      publish,
    })
    const firstController = new AbortController()
    const secondController = new AbortController()
    const first = selection.select(
      { account: 'A', origin: 'https://a.example' },
      firstController.signal,
    )
    const second = selection.select(
      { account: 'B', origin: 'https://b.example' },
      secondController.signal,
    )
    await vi.waitFor(() =>
      expect(selection.current()).toMatchObject({ account: 'A' }),
    )
    const firstId = selection.current()?.id
    if (!firstId) {
      throw new Error('Missing first selection')
    }
    expect(validate(firstId) && version(firstId) === 7).toBe(true)
    expect(selection.complete(firstId, 'unknown')).toBe(false)
    expect(selection.complete(firstId, null)).toBe(true)
    await expect(first).resolves.toBeNull()
    expect(selection.current()).toMatchObject({ account: 'B' })
    expect(selection.complete(firstId, 'office')).toBe(false)
    const secondId = selection.current()?.id
    if (!secondId) {
      throw new Error('Missing second selection')
    }
    expect(selection.complete(secondId, 'pdf')).toBe(true)
    await expect(second).resolves.toEqual(pdf)
    expect(selection.current()).toBeNull()
    expect(activate).toHaveBeenCalledTimes(2)
    expect(publish).toHaveBeenLastCalledWith(null)
  })

  it('removes disconnected selections without affecting later requests', async () => {
    const selection = createPrinterSelection({
      activate() {},
      listPrinters: async () => [office],
      publish() {},
    })
    const firstController = new AbortController()
    const secondController = new AbortController()
    const first = selection.select(
      { account: 'A', origin: 'https://a.example' },
      firstController.signal,
    )
    const second = selection.select(
      { account: 'B', origin: 'https://b.example' },
      secondController.signal,
    )
    await vi.waitFor(() =>
      expect(selection.current()).toMatchObject({ account: 'A' }),
    )
    firstController.abort()
    await expect(first).resolves.toBeNull()
    expect(selection.current()).toMatchObject({ account: 'B' })
    secondController.abort()
    await expect(second).resolves.toBeNull()
    expect(selection.current()).toBeNull()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createPairingCodeService,
  MAX_PAIRING_ATTEMPTS,
  PAIRING_CODE_TTL_MS,
} from '../main/services/pairing-code'

afterEach(() => vi.useRealTimers())

describe('pairing code notifications', () => {
  it('notifies on creation, consumption, failed attempts and expiry', () => {
    vi.useFakeTimers()
    const onChange = vi.fn()
    const pairing = createPairingCodeService(Date.now, onChange)
    const first = pairing.create()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(pairing.verify(first.code)).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(2)
    const second = pairing.create()
    const wrong = second.code === '000000' ? '000001' : '000000'
    for (let i = 0; i < MAX_PAIRING_ATTEMPTS; i++) {
      pairing.verify(wrong)
    }
    expect(pairing.current()).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(4)
    pairing.create()
    vi.advanceTimersByTime(PAIRING_CODE_TTL_MS)
    expect(pairing.current()).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(6)
    pairing.create()
    pairing.dispose()
    vi.advanceTimersByTime(PAIRING_CODE_TTL_MS)
    expect(onChange).toHaveBeenCalledTimes(7)
    expect(vi.getTimerCount()).toBe(0)
  })
})

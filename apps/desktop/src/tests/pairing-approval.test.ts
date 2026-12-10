import { validate, version } from 'uuid'
import { describe, expect, it, vi } from 'vitest'

import { createPairingApproval } from '../main/services/pairing-approval'

describe('desktop pairing approval', () => {
  it('confirms requests in order and rejects stale responses', async () => {
    const publish = vi.fn()
    const activate = vi.fn()
    const approval = createPairingApproval({ activate, publish })
    const controller = new AbortController()
    const first = approval.approve(
      {
        account: 'A',
        origin: 'https://a.example',
      },
      controller.signal,
    )
    const second = approval.approve(
      {
        account: 'B',
        origin: 'https://b.example',
      },
      controller.signal,
    )
    const firstId = approval.current()?.id
    if (!firstId) {
      throw new Error('Missing first approval')
    }
    expect(validate(firstId) && version(firstId) === 7).toBe(true)

    expect(approval.complete('unknown', true)).toBe(false)
    expect(approval.complete(firstId, true)).toBe(true)
    await expect(first).resolves.toBe('approved')
    expect(approval.current()).toMatchObject({ account: 'B' })
    expect(approval.complete(firstId, true)).toBe(false)
    const secondId = approval.current()?.id
    if (!secondId) {
      throw new Error('Missing second approval')
    }
    expect(approval.complete(secondId, false)).toBe(true)
    await expect(second).resolves.toBe('denied')
    expect(approval.current()).toBeNull()
    expect(activate).toHaveBeenCalledTimes(2)
    expect(publish).toHaveBeenLastCalledWith(null)
  })

  it('rejects pending requests when the window closes', async () => {
    const approval = createPairingApproval({ activate() {}, publish() {} })
    const controller = new AbortController()
    const first = approval.approve(
      { account: '', origin: 'https://a.example' },
      controller.signal,
    )
    const second = approval.approve(
      {
        account: '',
        origin: 'https://b.example',
      },
      controller.signal,
    )

    approval.cancelAll('workspace-closed')

    await expect(first).resolves.toBe('workspace-closed')
    await expect(second).resolves.toBe('workspace-closed')
    expect(approval.current()).toBeNull()
  })

  it('cancels an approval when its lifecycle signal is aborted', async () => {
    const publish = vi.fn()
    const controller = new AbortController()
    const approval = createPairingApproval({
      activate() {},
      publish,
    })
    const pending = approval.approve(
      { account: '', origin: 'https://a.example' },
      controller.signal,
    )

    controller.abort()

    await expect(pending).resolves.toBe('cancelled')
    expect(approval.current()).toBeNull()
    expect(publish).toHaveBeenLastCalledWith(null)
  })
})

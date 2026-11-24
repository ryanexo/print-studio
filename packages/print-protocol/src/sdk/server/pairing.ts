import type { DesktopServiceOptions, PairingCode } from './types.js'

import { ProtocolError } from '../../protocol/errors.js'
import { PAIRING_TTL_MS } from '../session-policy.js'

type ActivePairing = PairingCode & { attempts: number; pending: boolean }

/** 管理一次性验证码及跨会话的审批占用。 */
export function createPairingManager(
  options: Pick<DesktopServiceOptions, 'approve' | 'generatePairingCode'>,
  maxAttempts: number,
) {
  let current: ActivePairing | undefined

  return {
    clear() {
      current = undefined
    },
    create(): PairingCode {
      const code = options.generatePairingCode()
      if (!/^\d{6}$/.test(code)) {
        throw new Error('Expected a six-digit pairing code')
      }

      const expiresAt = Date.now() + PAIRING_TTL_MS
      current = { attempts: 0, code, expiresAt, pending: false }
      return { code, expiresAt }
    },
    async grant<T>(
      code: string,
      request: { account: string; origin: string },
      isActive: () => boolean,
      createTrust: () => T,
    ): Promise<T> {
      const active = current
      if (!active || active.expiresAt <= Date.now() || active.pending) {
        throw new ProtocolError('PAIRING_INVALID')
      }

      if (active.code !== code) {
        active.attempts++
        if (active.attempts >= maxAttempts) {
          current = undefined
        }
        throw new ProtocolError('PAIRING_INVALID')
      }

      active.pending = true
      try {
        const approved = await options.approve(request)
        if (
          !isActive() ||
          current !== active ||
          active.expiresAt <= Date.now()
        ) {
          throw new ProtocolError('PAIRING_EXPIRED')
        }
        if (!approved) {
          throw new ProtocolError('PAIRING_DECLINED')
        }

        return createTrust()
      } finally {
        if (current === active) {
          current = undefined
        }
      }
    },
    snapshot(): null | PairingCode {
      if (!current || current.expiresAt <= Date.now()) {
        return null
      }

      return { code: current.code, expiresAt: current.expiresAt }
    },
  }
}

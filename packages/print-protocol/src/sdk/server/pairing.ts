import type { DesktopServiceOptions, PairingCode } from './types.js'

import { ProtocolError } from '../../protocol/errors.js'
import { PAIRING_TTL_MS } from '../session-policy.js'

type ActivePairing = {
  /** 各网页来源在此配对码上已用掉的错误次数。 */
  attempts: Map<string, number>
  controller: AbortController
  pending: boolean
} & PairingCode

/**
 * 管理一次性配对码、按网页来源累计的错误次数，以及跨会话的审批占用。
 *
 * @param options - 配对审批和验证码生成。
 * @param maxAttempts - 单个来源在一个配对码上允许的错误次数。
 */
export function createPairingManager(
  options: Pick<DesktopServiceOptions, 'approve' | 'generatePairingCode'>,
  maxAttempts: number,
) {
  let current: ActivePairing | undefined

  return {
    clear() {
      const active = current
      current = undefined
      active?.controller.abort()
    },
    create(): PairingCode {
      const code = options.generatePairingCode()
      if (!/^\d{6}$/.test(code)) {
        throw new Error('Expected a six-digit pairing code')
      }

      const expiresAt = Date.now() + PAIRING_TTL_MS
      const previous = current
      current = {
        attempts: new Map(),
        code,
        controller: new AbortController(),
        expiresAt,
        pending: false,
      }
      previous?.controller.abort()
      return { code, expiresAt }
    },
    async grant<T>(
      code: string,
      request: { account: string; origin: string },
      signal: AbortSignal,
      createTrust: () => T,
    ): Promise<T> {
      const active = current
      if (!active || active.expiresAt <= Date.now() || active.pending) {
        throw new ProtocolError('PAIRING_INVALID')
      }

      // 错误次数按来源累计，其他网页的错误尝试不影响当前来源继续使用此码。
      const failed = active.attempts.get(request.origin) ?? 0
      if (failed >= maxAttempts || active.code !== code) {
        active.attempts.set(request.origin, failed + 1)
        throw new ProtocolError('PAIRING_INVALID')
      }

      active.pending = true
      const controller = active.controller
      const abort = () => controller.abort()
      const timeout = setTimeout(abort, active.expiresAt - Date.now())
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) {
        abort()
      }
      let resolveAbort: () => void = () => {}
      const aborted = new Promise<boolean>((resolve) => {
        resolveAbort = () => resolve(false)
        if (controller.signal.aborted) {
          resolveAbort()
        } else {
          controller.signal.addEventListener('abort', resolveAbort, {
            once: true,
          })
        }
      })
      try {
        const approval = Promise.resolve().then(() => {
          if (controller.signal.aborted) {
            return false
          }
          return options.approve(request, controller.signal)
        })
        const approved = await Promise.race([approval, aborted])
        if (
          controller.signal.aborted ||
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
        clearTimeout(timeout)
        signal.removeEventListener('abort', abort)
        controller.signal.removeEventListener('abort', resolveAbort)
        if (current === active) {
          current = undefined
        }
        controller.abort()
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

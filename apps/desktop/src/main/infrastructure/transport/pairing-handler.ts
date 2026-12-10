import type { PrintClientHandlers } from '@printstack/bridge'
import type { SessionInfo } from '@printstack/protocol'

import { ProtocolError } from '@printstack/protocol'

import type {
  ConnectionConfig,
  PairingApprovalOutcome,
} from '../../../shared/contracts'
import type { DiagnosticEntry } from '../../../shared/diagnostics'
import type { TrustStore } from '../storage/trust'

/** 组合配对码校验、用户审批和信任写入，供网页配对扩展注册。 */
export function createPairingHandler(options: {
  approve: (
    request: { account: string; origin: string },
    signal: AbortSignal,
  ) => Promise<PairingApprovalOutcome>
  grant: TrustStore['add']
  log(entry: DiagnosticEntry): void
  mode: ConnectionConfig['pairingMode']
  onGranted(): void
  sessionInfo(
    session: Readonly<SessionInfo>,
  ): NonNullable<DiagnosticEntry['details']>
  verifyCode?(code: string): boolean
}): PrintClientHandlers['pairing.pair'] {
  return async ({ account, code }, { session, signal }) => {
    const origin = session.origin
    const context = { ...options.sessionInfo(session), mode: options.mode }
    /** 记录拒绝或取消，仅保存固定原因码与协议错误码。 */
    function deny(reason: string, error: ProtocolError): never {
      const cancelled = error.code === 'REQUEST_CANCELLED'
      options.log({
        details: { ...context, code: error.code, reason },
        domain: 'pairing',
        event: 'pairing.authorization',
        level: cancelled ? 'info' : 'warn',
        message: cancelled ? '配对已取消' : '配对被拒',
        outcome: cancelled ? 'cancelled' : 'rejected',
      })
      throw error
    }
    if (session.principal) {
      deny('ALREADY_AUTHENTICATED', new ProtocolError('ALREADY_AUTHENTICATED'))
    }
    if (!origin) {
      return deny(
        'ORIGIN_MISSING',
        new ProtocolError(
          'AUTHENTICATION_FAILED',
          'Desktop authorization was denied',
        ),
      )
    }
    if (code !== undefined) {
      // 配对码按码计错，校验通过即消费；失败不产生确认弹窗。
      if (!options.verifyCode?.(code)) {
        deny('INVALID_PAIRING_CODE', new ProtocolError('PAIRING_INVALID'))
      }
    } else if (options.mode === 'code') {
      deny(
        'PAIRING_CODE_REQUIRED',
        new ProtocolError(
          'PAIRING_CODE_REQUIRED',
          'Desktop requires a pairing code',
        ),
      )
    }
    options.log({
      details: context,
      domain: 'pairing',
      event: 'pairing.approval_requested',
      level: 'info',
      message: '请求配对审批',
    })
    const outcome = await options.approve({ account, origin }, signal)
    if (signal.aborted || outcome === 'cancelled') {
      deny('REQUEST_CANCELLED', new ProtocolError('REQUEST_CANCELLED'))
    }
    if (outcome !== 'approved') {
      const reasons = {
        cancelled: 'REQUEST_CANCELLED',
        denied: 'USER_DENIED',
        unavailable: 'WORKSPACE_UNAVAILABLE',
        'workspace-closed': 'WORKSPACE_CLOSED',
      } as const
      deny(
        reasons[outcome],
        new ProtocolError(
          'AUTHENTICATION_FAILED',
          'Desktop authorization was denied',
        ),
      )
    }
    try {
      const { record, token } = options.grant(origin, account)
      options.log({
        details: { ...context, trust: record.id },
        domain: 'pairing',
        event: 'pairing.authorization',
        level: 'info',
        message: '配对成功',
        outcome: 'succeeded',
      })
      options.onGranted()
      return { token }
    } catch (error) {
      options.log({
        details: { ...context, code: 'TRUST_WRITE_FAILED' },
        domain: 'pairing',
        event: 'pairing.authorization',
        level: 'error',
        message: '保存配对授权失败',
        outcome: 'failed',
      })
      throw error
    }
  }
}

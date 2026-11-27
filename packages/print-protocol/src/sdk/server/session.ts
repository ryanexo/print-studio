import type { ResolveAccess } from '@/rpc/server.js'

import { ProtocolError } from '@/protocol/errors.js'

import type { TrustRecord } from './types.js'

type SessionPhase =
  | { kind: 'authenticated'; trust: TrustRecord }
  | { kind: 'initial' | 'negotiated' }
  | { kind: 'pairing'; startedAt: number }

/** 根据方法的访问级别选择可供处理器使用的会话上下文。 */
export type SessionContexts = {
  authenticated: {
    session: ServerSession
    signal: AbortSignal
    trust: TrustRecord
  }
  handshake: ServerSession
  negotiated: ServerSession
}

/** 单条连接的会话状态与访问规则。 */
export interface ServerSession {
  readonly access: ResolveAccess<SessionContexts>
  authenticate(trust: TrustRecord): void
  beginPairing(): void
  close(): void
  finishPairing(): void
  markReady(): void
  readonly origin: string
  pairingStartedAt(): number | undefined
  /** 连接关闭时中止。 */
  readonly signal: AbortSignal
  trustId(): string | undefined
}

/** 创建握手、配对和认证的会话状态及访问规则。 */
export function createServerSession(origin: string): ServerSession {
  let phase: SessionPhase = { kind: 'initial' }
  const controller = new AbortController()

  const session: ServerSession = {
    access: {
      authenticated() {
        requireHandshake()
        if (phase.kind !== 'authenticated') {
          throw new ProtocolError('AUTHENTICATION_REQUIRED')
        }
        return {
          session,
          signal: controller.signal,
          trust: phase.trust,
        }
      },
      handshake() {
        return session
      },
      negotiated() {
        requireHandshake()
        if (phase.kind === 'pairing') {
          throw new ProtocolError(
            'ALREADY_AUTHENTICATED',
            'Pairing approval in progress',
          )
        }
        if (phase.kind !== 'negotiated') {
          throw new ProtocolError('ALREADY_AUTHENTICATED')
        }
        return session
      },
    },
    authenticate(trust: TrustRecord) {
      phase = { kind: 'authenticated', trust }
    },
    beginPairing() {
      phase = { kind: 'pairing', startedAt: Date.now() }
    },
    close() {
      controller.abort()
    },
    finishPairing() {
      if (phase.kind === 'pairing') {
        phase = { kind: 'negotiated' }
      }
    },
    markReady() {
      if (phase.kind === 'initial') {
        phase = { kind: 'negotiated' }
      }
    },
    origin,
    pairingStartedAt() {
      return phase.kind === 'pairing' ? phase.startedAt : undefined
    },
    signal: controller.signal,
    trustId() {
      return phase.kind === 'authenticated' ? phase.trust.id : undefined
    },
  }

  function requireHandshake(): void {
    if (phase.kind === 'initial') {
      throw new ProtocolError('HANDSHAKE_REQUIRED')
    }
  }

  return session
}

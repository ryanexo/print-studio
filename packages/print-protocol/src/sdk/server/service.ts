import type { ResolveAccess } from '../../rpc/server.js'
import type { TextTransport, TransportClose } from '../../rpc/transport.js'
import type { ServerSession, SessionContexts } from './session.js'
import type { DesktopService, DesktopServiceOptions } from './types.js'

import { ProtocolError } from '../../protocol/errors.js'
import { resolveServiceLimits } from '../../protocol/limits.js'
import { hello } from '../../protocol/methods/session.js'
import { PROTOCOL_VERSION } from '../../protocol/version.js'
import { createRpcDispatcher } from '../../rpc/server.js'
import { createErrorReporter } from '../diagnostics.js'
import { PAIRING_TTL_MS } from '../session-policy.js'
import { createDesktopHandlers } from './handlers.js'
import { createPairingManager } from './pairing.js'
import { createServerSession } from './session.js'
import { createSubmissionRegistry } from './submissions.js'

const AUTH_TIMEOUT_MS = PAIRING_TTL_MS + 30_000

type Disconnect = (reason?: TransportClose) => void

/** 连接的在途请求达到上限后，各访问级别一律以 `SERVER_BUSY` 拒绝新请求。 */
const busyAccess: ResolveAccess<SessionContexts> = {
  authenticated: rejectBusy,
  handshake: rejectBusy,
  negotiated: rejectBusy,
}

function rejectBusy(): never {
  throw new ProtocolError('SERVER_BUSY')
}

/**
 * 创建与监听器无关的桌面打印服务。SDK 分派协议请求、校验权限并管理配对，宿主提供打印与存储能力。
 *
 * @param options - 打印操作、信任存储、配对审批、验证码生成及诊断回调。
 * @returns 服务句柄；用 `accept()` 接入已校验来源的连接，使用完毕后调用 `close()`。
 * @throws 服务名称或版本不符合握手契约时抛出协议错误。
 * @example
 * ```ts
 * const service = createDesktopService(options)
 * service.accept(verifiedOrigin, transport)
 * const pairing = service.createPairing()
 * ```
 */
export function createDesktopService(
  options: DesktopServiceOptions,
): DesktopService {
  const limits = resolveServiceLimits(options.limits)
  function service() {
    const print = options.printLimits?.()
    return hello.result({
      ...options.service,
      limits: resolveServiceLimits({ ...limits, print }),
      protocol: PROTOCOL_VERSION,
    })
  }
  service()
  const sessions = new Map<ServerSession, Disconnect>()
  const pairing = createPairingManager(options, limits.maxPairingAttempts)
  const submissions = createSubmissionRegistry(options.submitJob)
  const report = createErrorReporter(options.onError)
  const heartbeat: { time: null | number } = { time: null }
  let running = true

  const dispatch = createRpcDispatcher(
    createDesktopHandlers({
      heartbeat,
      isActive: (session) => sessions.has(session),
      log,
      options,
      pairing,
      service,
      submissions,
    }),
    report,
  )

  /** 输出宿主诊断日志，隔离回调异常。 */
  function log(message: string): void {
    try {
      options.log?.(message)
    } catch (error) {
      report(error)
    }
  }

  /** 为单条传输连接绑定会话及请求分派。 */
  function accept(origin: string, transport: TextTransport): void {
    if (!running || sessions.size >= limits.maxConnections) {
      transport.close({ kind: 'policy', message: 'Connection limit reached' })
      return
    }

    const session = createServerSession(origin)
    let inFlight = 0
    let timeout = setTimeout(checkAuthentication, AUTH_TIMEOUT_MS)

    function checkAuthentication(): void {
      const startedAt = session.pairingStartedAt()
      const remaining =
        startedAt === undefined ? 0 : startedAt + PAIRING_TTL_MS - Date.now()
      if (remaining > 0) {
        timeout = setTimeout(checkAuthentication, remaining)
        return
      }
      if (session.trustId() === undefined) {
        disconnect({ kind: 'policy', message: 'Authentication timed out' })
      }
    }
    let unsubscribe: () => void
    sessions.set(session, disconnect)

    try {
      unsubscribe = transport.subscribe({
        close: detach,
        message(text) {
          if (
            new TextEncoder().encode(text).byteLength > limits.maxMessageBytes
          ) {
            disconnect({ kind: 'policy', message: 'Resource limit reached' })
            return
          }
          void respond(text).catch((error: unknown) => {
            report(error)
            disconnect({ kind: 'internal', message: 'Request failed' })
          })
        },
      })
    } catch (error) {
      disconnect({ kind: 'internal', message: 'Subscription failed' })
      throw error
    }

    log(`网页连接：${origin}`)

    function detach(): boolean {
      if (!sessions.delete(session)) {
        return false
      }

      session.close()
      clearTimeout(timeout)
      unsubscribe?.()
      log(`网页断开：${origin}`)
      return true
    }

    function disconnect(reason?: TransportClose): void {
      if (detach()) {
        try {
          transport.close(reason)
        } catch (error) {
          report(error)
        }
      }
    }

    /** 分派一条请求；该连接的在途请求超过上限时，新请求以 `SERVER_BUSY` 应答，连接保持。 */
    async function respond(text: string): Promise<void> {
      if (!sessions.has(session)) {
        return
      }

      inFlight += 1
      let result: Awaited<ReturnType<typeof dispatch>>
      try {
        result = await dispatch(
          text,
          inFlight > limits.maxInFlightRequests ? busyAccess : session.access,
        )
      } finally {
        inFlight -= 1
      }
      if (!sessions.has(session)) {
        return
      }

      if ('close' in result) {
        disconnect(result.close)
      } else {
        transport.send(JSON.stringify(result.response))
      }
    }
  }

  return {
    accept,
    close() {
      running = false
      pairing.clear()
      submissions.clear()
      for (const disconnect of sessions.values()) {
        disconnect()
      }
    },
    createPairing() {
      if (!running) {
        throw new Error('Desktop service is closed')
      }
      return pairing.create()
    },
    info() {
      return {
        connections: [...sessions.keys()].filter(
          (session) => session.trustId() !== undefined,
        ).length,
        lastHeartbeat: heartbeat.time,
        limits: service().limits,
        pairing: pairing.snapshot(),
        trusts: options.trust
          .list()
          .map(({ account, createdAt, id, origin }) => {
            return { account, createdAt, id, origin }
          }),
      }
    },
    revoke(id) {
      const trust = options.trust.list().find((entry) => entry.id === id)
      options.trust.remove(id)
      submissions.revoke(id)
      for (const [session, disconnect] of sessions) {
        if (session.trustId() === id) {
          disconnect({ kind: 'policy', message: 'Trust revoked' })
        }
      }
      if (trust) {
        log(`撤销信任：${trust.origin}`)
      }
    },
  }
}

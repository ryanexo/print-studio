import type { Method, Result } from '@/protocol/methods/index.js'
import type { RpcHandler } from '@/rpc/server.js'

import { ProtocolError } from '@/protocol/errors.js'
import {
  cancelJob,
  getJob,
  listJobs,
  reserveJob,
  submitJob,
  unwatchJobs,
  watchJobs,
} from '@/protocol/methods/jobs.js'
import { listPrinters, selectPrinter } from '@/protocol/methods/printers.js'
import {
  authenticate,
  hello,
  pair,
  ping,
  status,
} from '@/protocol/methods/session.js'
import { PROTOCOL_VERSION } from '@/protocol/version.js'
import { createHandlerBinder } from '@/rpc/server.js'

import type { createPairingManager } from './pairing.js'
import type { SessionContexts } from './session.js'
import type { createSubmissionRegistry } from './submissions.js'
import type { DesktopServiceOptions } from './types.js'

import { PRINTER_SELECTION_TTL_MS } from '../session-policy.js'

type HandlerRecord = {
  [Name in Method]?: RpcHandler<SessionContexts, Name>
}

interface HandlerDependencies {
  heartbeat: { time: null | number }
  log: (message: string) => void
  options: DesktopServiceOptions
  pairing: ReturnType<typeof createPairingManager>
  service: () => Result<'hello'>
  submissions: ReturnType<typeof createSubmissionRegistry>
  /** 登记或移除当前连接的任务变更订阅。 */
  watching: {
    add(session: SessionContexts['authenticated']['session']): void
    delete(session: SessionContexts['authenticated']['session']): void
  }
}

/** 组装会话和打印方法，在此绑定宿主操作及协议定义。 */
export function createDesktopHandlers({
  heartbeat,
  log,
  options,
  pairing,
  service,
  submissions,
  watching,
}: HandlerDependencies): HandlerRecord {
  const bind = createHandlerBinder<SessionContexts>()

  const handlers: HandlerRecord = {
    [authenticate.name]: bind(authenticate, ({ token }, session) => {
      const trust = options.trust.authenticate(session.origin, token)
      if (!trust) {
        throw new ProtocolError('AUTHENTICATION_FAILED')
      }

      session.authenticate(trust)
      log(`认证成功：${session.origin}`)
      return { trustId: trust.id }
    }),
    [getJob.name]: bind(getJob, async ({ id }, { trust }) => {
      const job = await options.getJob(trust.id, id)
      if (!job) {
        throw new ProtocolError('JOB_NOT_FOUND')
      }

      return job
    }),
    [hello.name]: bind(hello, ({ protocol }, session) => {
      if (protocol !== PROTOCOL_VERSION) {
        throw new ProtocolError('PROTOCOL_MISMATCH')
      }

      session.markReady()
      return service()
    }),
    [listPrinters.name]: bind(listPrinters, () => options.listPrinters()),
    [pair.name]: bind(pair, async ({ account, code }, session) => {
      session.beginPairing()

      try {
        return await pairing.grant(
          code,
          { account, origin: session.origin },
          session.signal,
          () => {
            const { record, token } = options.trust.add(session.origin, account)
            session.authenticate(record)
            log(`配对成功：${session.origin}`)
            return { token, trustId: record.id }
          },
        )
      } finally {
        session.finishPairing()
      }
    }),
    [ping.name]: bind(ping, () => {
      heartbeat.time = Date.now()
      return { time: heartbeat.time }
    }),
    [reserveJob.name]: bind(reserveJob, (_params, { trust }) => {
      return { token: submissions.reserve(trust.id) }
    }),
    [selectPrinter.name]: bind(
      selectPrinter,
      async (_params, { signal, trust }) => {
        if (!options.selectPrinter) {
          throw new ProtocolError('PRINTER_SELECTION_UNAVAILABLE')
        }

        const controller = new AbortController()
        const stop = () => controller.abort()
        const timeout = setTimeout(stop, PRINTER_SELECTION_TTL_MS)
        signal.addEventListener('abort', stop, { once: true })
        if (signal.aborted) {
          stop()
        }

        try {
          const aborted = new Promise<null>((resolve) => {
            if (controller.signal.aborted) {
              resolve(null)
            } else {
              controller.signal.addEventListener('abort', () => resolve(null), {
                once: true,
              })
            }
          })
          const result = await Promise.race([
            options.selectPrinter(trust, controller.signal),
            aborted,
          ])
          if (!result) {
            throw new ProtocolError(
              controller.signal.aborted
                ? 'PRINTER_SELECTION_EXPIRED'
                : 'PRINTER_SELECTION_CANCELLED',
            )
          }
          return result
        } finally {
          clearTimeout(timeout)
          signal.removeEventListener('abort', stop)
          controller.abort()
        }
      },
    ),
    [status.name]: bind(status, () => {
      return { ...service(), lastHeartbeat: heartbeat.time }
    }),
    [submitJob.name]: bind(submitJob, ({ request, token }, { trust }) =>
      submissions.submit(trust.id, token, request),
    ),
    [unwatchJobs.name]: bind(unwatchJobs, (_params, { session }) => {
      watching.delete(session)
      return {}
    }),
    [watchJobs.name]: bind(watchJobs, (_params, { session }) => {
      watching.add(session)
      return {}
    }),
  }

  // 未提供可选宿主操作时不注册对应方法，分派器返回 METHOD_NOT_FOUND。
  if (options.cancelJob) {
    handlers[cancelJob.name] = bind(cancelJob, async ({ id }, { trust }) => {
      const job = await options.cancelJob?.(trust.id, id)
      if (!job) {
        throw new ProtocolError('JOB_NOT_FOUND')
      }

      return job
    })
  }
  if (options.listJobs) {
    handlers[listJobs.name] = bind(listJobs, (params, { trust }) => {
      const listJobsByTrust = options.listJobs
      if (!listJobsByTrust) {
        throw new ProtocolError('METHOD_NOT_FOUND')
      }
      return listJobsByTrust(trust.id, params)
    })
  }
  return handlers
}

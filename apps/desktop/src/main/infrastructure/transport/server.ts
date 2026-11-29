import type { HandlerContext, ServiceLimits } from '@printstack/protocol/server'

import {
  decodeCredential,
  parsePrintRequest,
  PRINT_CLIENT_PATH,
} from '@printstack/print-client/contracts'
import { registerPrintClient } from '@printstack/print-client/server'
import { ProtocolError } from '@printstack/protocol'
import {
  createConnectionServer as bindWebSocket,
  ProtocolServer,
} from '@printstack/protocol/server'
import stringify from 'fast-json-stable-stringify'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'

import type {
  ConnectionConfig,
  PairingCodeInfo,
  PrinterInfo,
  ServerInfo,
} from '@/shared/contracts'

import { parseOrigin } from '@/shared/connection-validation'

import type { createJobQueue } from '../../core/queue'
import type { TrustRecord, TrustStore } from '../storage/trust'

import { parseConnectionConfig } from '../../core/config'
import { previewPrinter } from '../../core/printers'
import { PrintQueueError } from '../../core/queue'

/** 连接桌面审批、信任存储和打印队列与 v2 服务。 */
export async function createConnectionServer(options: {
  approve: (
    request: { account: string; origin: string },
    signal: AbortSignal,
  ) => Promise<boolean>
  config: ConnectionConfig
  limits?: Partial<ServiceLimits>
  log?: (message: string) => void
  /** 一次性配对码服务；提供后网页可用 `print-client.pair` 的 `code` 完成预校验。 */
  pairingCode?: {
    create(): PairingCodeInfo
    current(): null | PairingCodeInfo
    verify(code: string): boolean
  }
  printerSettings: {
    current(): { defaultPrinter: null | string }
    listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
    silentTarget(): null | string
  }
  queue: Pick<
    ReturnType<typeof createJobQueue>,
    'cancel' | 'get' | 'getSubmission' | 'limits' | 'listJobs' | 'submit'
  >
  selectPrinter?: (
    trust: TrustRecord,
    signal: AbortSignal,
    unavailableTarget: null | string,
  ) => Promise<null | PrinterInfo>
  trust: TrustStore
}) {
  const config = parseConnectionConfig(options.config)
  const tls = config.tlsEnabled
  const host = config.host
  const hostHeader = host.includes(':') ? '[' + host + ']' : host
  const url =
    (tls ? 'wss' : 'ws') +
    '://' +
    hostHeader +
    ':' +
    config.port +
    PRINT_CLIENT_PATH
  const authority = new URL(url).host
  const allowedOrigins = new Set(config.allowedOrigins)
  const report = (error: unknown) => {
    options.log?.('通信错误：' + String(error))
    console.error(error)
  }
  const protocol = new ProtocolServer({
    async authenticate(value, { origin }) {
      const { token } = decodeCredential(value)
      const trust = origin && options.trust.authenticate(origin, token)
      if (!trust) {
        throw new ProtocolError('AUTHENTICATION_FAILED')
      }
      return { id: trust.id }
    },
    diagnostics: (_message, error) => report(error ?? _message),
    limits: options.limits,
  })

  function requireTrust({ session, signal }: HandlerContext): TrustRecord {
    signal.throwIfAborted()
    const trust = session.principal && options.trust.get(session.principal.id)
    if (!trust || trust.origin !== session.origin) {
      throw new ProtocolError('AUTHENTICATION_REQUIRED')
    }
    return trust
  }

  function owner(context: HandlerContext): string {
    return 'web:' + requireTrust(context).id
  }

  registerPrintClient(protocol, {
    'print-client.cancel'({ id }, context) {
      try {
        const job = options.queue.cancel(owner(context), id)
        if (!job) {
          throw new ProtocolError('JOB_NOT_FOUND')
        }
        return job
      } catch (error) {
        if (error instanceof PrintQueueError && error.reason === 'conflict') {
          throw new ProtocolError('JOB_NOT_CANCELLABLE', error.message)
        }
        throw error
      }
    },
    'print-client.get'({ id }, context) {
      const job = options.queue.get(owner(context), id)
      if (!job) {
        throw new ProtocolError('JOB_NOT_FOUND')
      }
      return job
    },
    'print-client.list'(params, context) {
      return options.queue.listJobs(owner(context), params)
    },
    async 'print-client.pair'({ account, code }, { session, signal }) {
      if (session.principal) {
        throw new ProtocolError('ALREADY_AUTHENTICATED')
      }
      const origin = session.origin
      if (!origin) {
        throw new ProtocolError(
          'AUTHENTICATION_FAILED',
          'Desktop authorization was denied',
        )
      }
      if (code !== undefined) {
        // 配对码按码计错，校验通过即消费；失败不产生确认弹窗。
        if (!options.pairingCode?.verify(code)) {
          throw new ProtocolError('PAIRING_INVALID')
        }
      } else if (config.pairingMode === 'code') {
        throw new ProtocolError(
          'PAIRING_CODE_REQUIRED',
          'Desktop requires a pairing code',
        )
      }
      if (!(await options.approve({ account, origin }, signal))) {
        throw new ProtocolError(
          'AUTHENTICATION_FAILED',
          'Desktop authorization was denied',
        )
      }
      signal.throwIfAborted()
      const { token } = options.trust.add(origin, account)
      return { token }
    },
    async 'print-client.printers'(_params, context) {
      requireTrust(context)
      const printers = await options.printerSettings.listPrinters()
      requireTrust(context)
      return printers.map(({ name, ...printer }) => {
        return { ...printer, id: name }
      })
    },
    async 'print-client.submit'(submission, context) {
      const jobOwner = owner(context)
      const { printerId, ...request } = submission
      const digest =
        'web:' +
        createHash('sha256').update(stringify(submission)).digest('hex')
      try {
        const existing = options.queue.getSubmission(
          jobOwner,
          request.idempotencyKey,
          digest,
        )
        if (existing) {
          return existing
        }
        parsePrintRequest(
          { ...request, printerName: printerId ?? 'unresolved' },
          options.queue.limits,
        )
        const silent = request.options?.mode === 'silent'
        const printers = await options.printerSettings.listPrinters(silent)
        const trust = requireTrust(context)
        let printer: null | PrinterInfo | undefined
        if (printerId !== undefined) {
          printer = printers.find((item) => item.name === printerId)
        } else if (silent) {
          const target = options.printerSettings.silentTarget()
          printer = printers.find((item) => item.name === target)
          if (!printer && printers.length > 0 && options.selectPrinter) {
            printer = await options.selectPrinter(trust, context.signal, target)
            if (!printer) {
              throw new ProtocolError('PRINTER_SELECTION_CANCELLED')
            }
          }
        } else {
          const { defaultPrinter } = options.printerSettings.current()
          printer = previewPrinter(printers, defaultPrinter)
        }
        requireTrust(context)
        if (!printer) {
          throw new ProtocolError('PRINTER_UNAVAILABLE')
        }
        return options.queue.submit(
          jobOwner,
          { ...request, printerName: printer.name },
          undefined,
          digest,
        )
      } catch (error) {
        if (error instanceof PrintQueueError) {
          const codes = {
            conflict: 'IDEMPOTENCY_CONFLICT',
            full: 'QUEUE_FULL',
            size: 'MESSAGE_TOO_LARGE',
          }
          throw new ProtocolError(codes[error.reason], error.message)
        }
        throw error
      }
    },
  })

  const http = tls
    ? createHttpsServer({
        cert: readFileSync(config.certificatePath),
        key: readFileSync(config.keyPath),
      })
    : createHttpServer()
  http.on('request', (_request, response) => {
    response.writeHead(404, { 'Cache-Control': 'no-store' })
    response.end()
  })
  const listener = bindWebSocket(protocol, {
    allowedOrigins(origin) {
      try {
        const normalized = parseOrigin(origin)
        return allowedOrigins.size === 0 || allowedOrigins.has(normalized)
      } catch {
        return false
      }
    },
    authority,
    path: PRINT_CLIENT_PATH,
    server: http,
  })
  try {
    await new Promise<void>((resolve, reject) => {
      http.once('error', reject)
      http.listen(config.port, host, () => {
        http.off('error', reject)
        resolve()
      })
    })
  } catch (error) {
    protocol.close()
    await listener.close()
    throw error
  }
  http.on('error', report)

  let closing: Promise<void> | undefined
  return {
    close(): Promise<void> {
      closing ??= (async () => {
        protocol.close()
        const wait = new Promise<void>((resolve, reject) => {
          http.close((error) => (error ? reject(error) : resolve()))
          http.closeAllConnections()
        })
        await Promise.all([listener.close(), wait])
      })()
      return closing
    },
    /** 生成一次性配对码并替换旧码；调用方负责刷新界面。 */
    createPairing(): PairingCodeInfo {
      if (!options.pairingCode) {
        throw new Error('Pairing code service is not configured')
      }
      return options.pairingCode.create()
    },
    info(): ServerInfo {
      return {
        config: structuredClone(config),
        connections: protocol.authenticatedConnections,
        pairing: options.pairingCode?.current() ?? null,
        trusts: options.trust.list(),
        url,
      }
    },
    revoke(id: string): void {
      options.trust.remove(id)
      protocol.disconnectPrincipal(id)
    },
  }
}

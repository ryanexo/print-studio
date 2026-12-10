import type { DesktopUpdateHandlers } from '@printstack/bridge'
import type {
  HandlerContext,
  ServerLimits,
  TransportCloseReason,
} from '@printstack/protocol'

import {
  decodeCredential,
  parsePrintPayload,
  PRINT_CLIENT_PATH,
  registerDesktopInfo,
  registerDesktopUpdate,
  registerPrintClient,
} from '@printstack/bridge'
import { ProtocolError, Server } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'
import { readFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'

import type {
  ConnectionConfig,
  PairingApprovalOutcome,
  PairingCodeInfo,
  PrinterInfo,
  ServerInfo,
} from '../../../shared/contracts'
import type { DiagnosticEntry } from '../../../shared/diagnostics'
import type { createJobQueue } from '../../core/queue'
import type { TrustRecord, TrustStore } from '../storage/trust'

import { isHttpWebOrigin } from '../../../shared/connection-validation'
import { parseConnectionConfig } from '../../core/config'
import { previewPrinter } from '../../core/printers'
import { digestRequest, PrintQueueError } from '../../core/queue'
import { createConnectionDiagnostics } from './diagnostic-events'
import { createPairingHandler } from './pairing-handler'

/** 连接审计事件的可读关闭原因。 */
function describeCloseReason(
  reason: Readonly<TransportCloseReason> | undefined,
): string | undefined {
  return reason && `${reason.kind} ${reason.message}`
}

/** 将桌面审批、信任存储和打印队列接入协议服务。 */
export async function createConnectionServer(options: {
  approve: (
    request: { account: string; origin: string },
    signal: AbortSignal,
  ) => Promise<PairingApprovalOutcome>
  config: ConnectionConfig
  limits?: Partial<ServerLimits>
  log?: (entry: DiagnosticEntry) => void
  /** 配对授权或已认证连接数改变后，通知宿主刷新连接快照。 */
  onChange?: () => void
  /** 一次性配对码服务；提供后网页可用 `pairing.pair` 的 `code` 完成预校验。 */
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
  update?: {
    close(): Promise<void>
    disconnect(session: string): void
    handlers: Required<DesktopUpdateHandlers>
  }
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
  const { flush, log, reject, request, sessionInfo } =
    createConnectionDiagnostics(options.log)
  const report = (error: unknown) => {
    log({
      details: { code: 'INTERNAL_ERROR' },
      domain: 'service',
      level: 'error',
      message: '通信错误',
    })
    console.error(error)
  }
  /** 发布连接变化，不让宿主通知异常改变配对结果。 */
  function publishChange(): void {
    try {
      options.onChange?.()
    } catch (error) {
      report(error)
    }
  }

  const update = options.update
  const protocol = new Server({
    async authenticate(value, { origin }) {
      const { token } = decodeCredential(value)
      const trust = origin && options.trust.authenticate(origin, token)
      if (!trust) {
        throw new ProtocolError('AUTHENTICATION_FAILED')
      }
      return { id: trust.id }
    },
    diagnostics: (message, error) => report(error ?? message),
    limits: options.limits,
    onAuthenticatedConnectionCountChanged: publishChange,
    onConnectionAccepted: (session) =>
      log({
        details: { ...sessionInfo(session), transport: tls ? 'wss' : 'ws' },
        domain: 'connection',
        event: 'connection.accepted',
        level: 'info',
        message: '网页连接',
        outcome: 'succeeded',
      }),
    onConnectionClosed: (session, reason) => {
      try {
        update?.disconnect(session.id)
      } finally {
        log({
          details: {
            ...sessionInfo(session),
            authenticated: Boolean(session.principal),
            reason: describeCloseReason(reason),
          },
          domain: 'connection',
          event: 'connection.closed',
          level:
            reason?.kind === 'internal' || reason?.kind === 'protocol'
              ? 'warn'
              : 'info',
          message: '网页断开',
        })
      }
    },
    onConnectionRejected: (code) => reject(code, 'protocol'),
    onRequestCompleted: options.log ? request : undefined,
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

  /** 按显式选择、静默目标或预览默认值解析打印机。 */
  async function resolveSubmissionPrinter(
    context: HandlerContext,
    printerId: string | undefined,
    silent: boolean,
  ): Promise<PrinterInfo | undefined> {
    let printers = await options.printerSettings.listPrinters()
    requireTrust(context)

    if (printerId !== undefined) {
      const match = printers.find((item) => item.name === printerId)
      if (match || !silent) {
        return match
      }
      printers = await options.printerSettings.listPrinters(true)
      requireTrust(context)
      return printers.find((item) => item.name === printerId)
    }
    if (!silent) {
      const { defaultPrinter } = options.printerSettings.current()
      return previewPrinter(printers, defaultPrinter)
    }

    let target = options.printerSettings.silentTarget()
    const cached = printers.find((item) => item.name === target)
    if (cached) {
      return cached
    }

    printers = await options.printerSettings.listPrinters(true)
    const trust = requireTrust(context)
    target = options.printerSettings.silentTarget()
    const printer = printers.find((item) => item.name === target)
    if (printer || printers.length === 0 || !options.selectPrinter) {
      return printer
    }

    const selected = await options.selectPrinter(trust, context.signal, target)
    if (!selected) {
      throw new ProtocolError('PRINTER_SELECTION_CANCELLED')
    }
    return selected
  }

  registerDesktopInfo(protocol, { pairingMode: () => config.pairingMode })
  registerPrintClient(protocol, {
    'pairing.pair': createPairingHandler({
      approve: options.approve,
      grant: (origin, account) => options.trust.add(origin, account),
      log,
      mode: config.pairingMode,
      onGranted: publishChange,
      sessionInfo,
      verifyCode: (code) => options.pairingCode?.verify(code) ?? false,
    }),
    'print.jobs.cancel'({ id }, context) {
      try {
        const job = options.queue.cancel(owner(context), id)
        if (!job) {
          throw new ProtocolError('JOB_NOT_FOUND')
        }
        log({
          details: {
            ...sessionInfo(context.session),
            job: job.id,
          },
          domain: 'print',
          level: 'info',
          message: '打印取消',
        })
        return job
      } catch (error) {
        if (error instanceof PrintQueueError && error.reason === 'conflict') {
          logPrintDenial(context, 'JOB_NOT_CANCELLABLE')
          throw new ProtocolError('JOB_NOT_CANCELLABLE', error.message)
        }
        if (error instanceof ProtocolError) {
          logPrintDenial(context, error.code)
        }
        throw error
      }
    },
    'print.jobs.get'({ id }, context) {
      const job = options.queue.get(owner(context), id)
      if (!job) {
        throw new ProtocolError('JOB_NOT_FOUND')
      }
      return job
    },
    'print.jobs.list'(params, context) {
      return options.queue.listJobs(owner(context), params)
    },
    async 'print.jobs.submit'(submission, context) {
      const jobOwner = owner(context)
      const { printerId, ...request } = submission
      const digest = 'web:' + digestRequest(submission)
      try {
        const existing = options.queue.getSubmission(
          jobOwner,
          request.idempotencyKey,
          digest,
        )
        if (existing) {
          log({
            details: {
              ...sessionInfo(context.session),
              job: existing.id,
            },
            domain: 'print',
            level: 'info',
            message: '打印提交：幂等命中',
          })
          return existing
        }
        parsePrintPayload(request, options.queue.limits)
        const printer = await resolveSubmissionPrinter(
          context,
          printerId,
          request.options?.mode === 'silent',
        )
        requireTrust(context)
        if (!printer) {
          throw new ProtocolError('PRINTER_UNAVAILABLE')
        }
        const job = options.queue.submit(
          jobOwner,
          { ...request, printerName: printer.name },
          undefined,
          digest,
        )
        log({
          details: {
            ...sessionInfo(context.session),
            job: job.id,
            printer: printer.name,
          },
          domain: 'print',
          level: 'info',
          message: '打印提交',
        })
        return job
      } catch (error) {
        if (error instanceof PrintQueueError) {
          const codes = {
            conflict: 'IDEMPOTENCY_CONFLICT',
            full: 'QUEUE_FULL',
            size: 'MESSAGE_TOO_LARGE',
          }
          logPrintDenial(context, codes[error.reason])
          throw new ProtocolError(codes[error.reason], error.message)
        }
        if (error instanceof ProtocolError) {
          logPrintDenial(context, error.code)
        }
        throw error
      }
    },
    async 'print.printers.list'(_params, context) {
      requireTrust(context)
      const printers = await options.printerSettings.listPrinters()
      requireTrust(context)
      return printers.map(({ name, ...printer }) => {
        return { ...printer, id: name }
      })
    },
  })

  /** 记录一次被拒绝的打印请求；不包含请求内容。 */
  function logPrintDenial(context: HandlerContext, code: string): void {
    log({
      details: {
        code,
        ...sessionInfo(context.session),
      },
      domain: 'print',
      level: 'warn',
      message: '打印请求被拒',
    })
  }

  if (update) {
    /** 每次读写都复查当前信任记录，不只依赖连接建立时的认证。 */
    function authorized<Params, Result>(
      handler: (params: Params, context: HandlerContext) => Result,
    ): (params: Params, context: HandlerContext) => Result {
      return (params, context) => {
        requireTrust(context)
        return handler(params, context)
      }
    }

    const { handlers } = update
    registerDesktopUpdate(protocol, {
      'update.append': authorized(handlers['update.append']),
      'update.cancel': authorized(handlers['update.cancel']),
      'update.check': authorized(handlers['update.check']),
      'update.finish': authorized(handlers['update.finish']),
      'update.offer': authorized(handlers['update.offer']),
    })
  }

  const http = tls
    ? createHttpsServer({
        cert: readFileSync(config.certificatePath),
        key: readFileSync(config.keyPath),
      })
    : createHttpServer()
  if (tls) {
    http.on('tlsClientError', (error) => {
      const code = (error as NodeJS.ErrnoException).code
      const tlsCode =
        code && /^ERR_(?:SSL|TLS)_[A-Z0-9_]+$/.test(code) ? code : undefined
      reject('TLS_HANDSHAKE_FAILED', 'tls', tlsCode)
    })
  }
  http.on('request', (_request, response) => {
    response.writeHead(404, { 'Cache-Control': 'no-store' })
    response.end()
  })
  const listener = createWebSocketServer(protocol, {
    allowedOrigins: isHttpWebOrigin,
    authority,
    diagnostics: (message, error) => report(error ?? message),
    httpServer: http,
    onUpgradeRejected: (code) => reject(code, 'websocket'),
    path: PRINT_CLIENT_PATH,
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
    await Promise.all([listener.close(), update?.close()])
    throw error
  }
  http.on('error', report)

  let closing: Promise<void> | undefined
  return {
    close(): Promise<void> {
      closing ??= (async () => {
        protocol.close()
        flush()
        const wait = new Promise<void>((resolve, reject) => {
          http.close((error) => (error ? reject(error) : resolve()))
          http.closeAllConnections()
        })
        await Promise.all([listener.close(), update?.close(), wait])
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
        connections: protocol.authenticatedConnectionCount,
        pairing: options.pairingCode?.current() ?? null,
        trusts: options.trust.list(),
        url,
      }
    },
    revoke(id: string): void {
      const trust = options.trust.get(id)
      options.trust.remove(id)
      protocol.disconnectPrincipal(id)
      if (trust) {
        log({
          details: {
            origin: trust.origin,
            trust: trust.id,
          },
          domain: 'pairing',
          event: 'pairing.trust_revoked',
          level: 'info',
          message: '撤销信任',
        })
      }
    },
  }
}

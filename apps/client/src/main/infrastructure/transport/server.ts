import type { ServiceLimits } from '@printstack/print-protocol'
import type { TrustRecord, TrustStore } from '@printstack/print-protocol/server'

import { ProtocolError } from '@printstack/print-protocol'
import { createConnectionServer as createProtocolServer } from '@printstack/print-protocol/server'
import { readFileSync } from 'node:fs'

import type {
  ConnectionConfig,
  PrinterInfo,
  ServerInfo,
} from '@/shared/contracts'

import type { createJobQueue, PrintExecutor } from '../../core/queue'

import { parseConnectionConfig } from '../../core/config'
import { PrintQueueError } from '../../core/queue'

/** 连接桌面配置、审批、信任存储及打印队列与协议服务。 */
export async function createConnectionServer(options: {
  approve: (
    request: { account: string; origin: string },
    signal: AbortSignal,
  ) => Promise<boolean>
  config: ConnectionConfig
  executor: PrintExecutor
  limits?: Partial<Omit<ServiceLimits, 'print'>>
  log?: (message: string) => void
  queue: ReturnType<typeof createJobQueue>
  selectPrinter?: (
    trust: TrustRecord,
    signal: AbortSignal,
  ) => Promise<null | PrinterInfo>
  trust: TrustStore
  version: string
}) {
  const config = parseConnectionConfig(options.config)
  const webOwnerPrefix = 'web:'
  const server = await createProtocolServer({
    allowedOrigins: config.allowedOrigins,
    approve: options.approve,
    cancelJob: (trustId, id) => {
      try {
        return options.queue.cancel(`${webOwnerPrefix}${trustId}`, id)
      } catch (error) {
        if (error instanceof PrintQueueError && error.reason === 'conflict') {
          throw new ProtocolError('JOB_NOT_CANCELLABLE', error.message)
        }
        throw error
      }
    },
    getJob: (trustId, id) =>
      options.queue.get(`${webOwnerPrefix}${trustId}`, id),
    host: config.host,
    limits: options.limits,
    listJobs: (trustId, params) =>
      options.queue.listJobs(`${webOwnerPrefix}${trustId}`, params),
    listPrinters: () => options.executor.listPrinters(),
    log: options.log,
    onError(error) {
      options.log?.(`通信错误：${String(error)}`)
      console.error(error)
    },
    port: config.port,
    printLimits: () => options.queue.limits,
    selectPrinter: options.selectPrinter,
    service: { name: 'Print Studio', version: options.version },
    submitJob(trustId, request) {
      try {
        return options.queue.submit(`${webOwnerPrefix}${trustId}`, request)
      } catch (error) {
        if (
          !(error instanceof PrintQueueError) ||
          error.reason === 'conflict'
        ) {
          throw error
        }
        const codes = {
          full: 'QUEUE_FULL',
          size: 'INVALID_PARAMS',
        } as const
        throw new ProtocolError(codes[error.reason], error.message)
      }
    },
    tls: config.certificatePath
      ? {
          cert: readFileSync(config.certificatePath),
          key: readFileSync(config.keyPath),
        }
      : undefined,
    trust: options.trust,
  })
  return {
    ...server,
    info(): ServerInfo {
      return { ...server.info(), config: structuredClone(config) }
    },
    publishJobsChanged(owner: string): void {
      if (owner.startsWith(webOwnerPrefix)) {
        server.publishJobsChanged(owner.slice(webOwnerPrefix.length))
      }
    },
  }
}

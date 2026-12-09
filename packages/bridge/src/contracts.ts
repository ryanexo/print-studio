import {
  DEFAULT_SERVER_LIMITS,
  PROTOCOL_VERSION,
  ProtocolError,
} from '@printstack/protocol'

import type { PrintDocument, PrintSettings } from './contracts/print'

import {
  array,
  empty,
  integer,
  invalid,
  record,
  text,
} from './contracts/decode'
import { method } from './contracts/method'
import {
  decodeJob,
  decodePrinter,
  jobStatuses,
  parsePrintPayload,
} from './contracts/print'

export { isRecord } from './contracts/decode'
export { desktopInfoContract } from './contracts/desktop-info'
export type { DesktopInfo, DesktopInfoKey } from './contracts/desktop-info'
export * from './contracts/limits'
export { decodeCredential, pairingContract } from './contracts/pairing'
export * from './contracts/print'
export * from './contracts/update'

/** 桌面监听器上的 WebSocket 路径。 */
export const PRINT_CLIENT_PATH = `/v${PROTOCOL_VERSION}`
export const DEFAULT_HOST = '127.0.0.1'
export const DEFAULT_PORT = 17890
/** 为 RPC 信封保留空间后，可提交的 UTF-8 JSON 字节数。 */
export const MAX_SUBMIT_BYTES = DEFAULT_SERVER_LIMITS.maxMessageBytes - 1024
/** 直接内容在 Base64 编码前的字节上限，最终仍受整个请求的预算约束。 */
export const MAX_DIRECT_BYTES = Math.floor(MAX_SUBMIT_BYTES / 4) * 3

/** 打印机、份数和执行参数。 */
export interface SubmitOptions {
  copies?: number
  idempotencyKey?: string
  options?: PrintSettings
  printerId?: string
}

/** 网页可提交模板、HTML 或 PDF，三者互斥。 */
export type PrintInput = SubmitOptions &
  (
    | {
        document: PrintDocument
        html?: never
        input: Record<string, unknown>
        pdf?: never
      }
    | { document?: never; html: string; input?: never; pdf?: never }
    | {
        document?: never
        html?: never
        input?: never
        pdf: ArrayBuffer | Blob | Uint8Array
      }
  )

/** 将请求转为可稳定传输的 JSON 快照并检查字节预算。 */
export function snapshotSubmission(value: unknown): unknown {
  let json: string
  try {
    json = JSON.stringify(value)
  } catch {
    return invalid()
  }
  if (!json) {
    invalid()
  }
  if (
    json.length > MAX_SUBMIT_BYTES ||
    new TextEncoder().encode(json).length > MAX_SUBMIT_BYTES
  ) {
    throw new ProtocolError(
      'MESSAGE_TOO_LARGE',
      'Print request exceeds the message budget',
    )
  }
  return JSON.parse(json)
}

/** 解码尚未解析目标设备的网页提交。 */
export function decodeSubmission(value: unknown) {
  const data = record(snapshotSubmission(value))
  return {
    ...parsePrintPayload(data),
    ...(data.printerId === undefined
      ? {}
      : { printerId: nonBlank(data.printerId, 512) }),
  }
}

/** 打印提交参数。 */
export type Submission = ReturnType<typeof decodeSubmission>

function nonBlank(value: unknown, max: number): string {
  const result = text(value, 1, max)
  return result.trim() ? result : invalid()
}

function jobId(value: unknown) {
  return { id: nonBlank(record(value).id, 128) }
}

function listOptions(value: unknown) {
  const data = record(value)
  return {
    ...(data.limit === undefined
      ? {}
      : { limit: integer(data.limit, 1, 1000) }),
    ...(data.status === undefined
      ? {}
      : {
          status: jobStatuses.find((item) => item === data.status) ?? invalid(),
        }),
  }
}

/** 网页 SDK 与宿主共同注册的打印扩展。 */
export const printClientContract = Object.freeze({
  events: Object.freeze({}),
  id: 'print',
  methods: Object.freeze({
    'print.jobs.cancel': method(jobId, decodeJob),
    'print.jobs.get': method(jobId, decodeJob),
    'print.jobs.list': method(listOptions, (value) => array(value, decodeJob)),
    'print.jobs.submit': method(decodeSubmission, decodeJob),
    'print.printers.list': method(empty, (value) =>
      array(value, (item) => {
        const entry = record(item)
        const { name, ...printer } = decodePrinter({ ...entry, name: entry.id })
        return { ...printer, id: name }
      }),
    ),
  }),
  version: 1,
})

/** 网页可枚举和选择的打印机。 */
export type Printer = ReturnType<
  (typeof printClientContract.methods)['print.printers.list']['result']['decode']
>[number]
/** 任务列表筛选条件。 */
export type ListJobsOptions = ReturnType<typeof listOptions>

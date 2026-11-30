import type {
  Decoder,
  MemberAccess,
  MethodContract,
} from '@printstack/protocol'

import {
  DEFAULT_SERVER_LIMITS,
  jsonPayload,
  PROTOCOL_VERSION,
  ProtocolError,
} from '@printstack/protocol'

import type { PrintDocument, PrintSettings } from './contracts/print'

import { array, empty, integer, isRecord, record } from './contracts/decode'
import {
  decodeJob,
  decodePrinter,
  jobStatuses,
  parsePrintRequest,
} from './contracts/print'

export { isRecord } from './contracts/decode'
export * from './contracts/limits'
export * from './contracts/print'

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

function invalid(): never {
  throw new ProtocolError('INVALID_PARAMS')
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    invalid()
  }
  return value
}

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

/** 复用宿主打印校验，仅将设备改为可选标识。 */
export function decodeSubmission(value: unknown) {
  const data = snapshotSubmission(value)
  if (!isRecord(data)) {
    return invalid()
  }
  const { printerName, ...request } = parsePrintRequest({
    ...data,
    printerName:
      data.printerId === undefined ? 'unresolved' : text(data.printerId, 512),
  })
  return {
    ...request,
    ...(data.printerId === undefined ? {} : { printerId: printerName }),
  }
}

/** 打印提交参数。 */
export type Submission = ReturnType<typeof decodeSubmission>

function method<P, R>(
  params: Decoder<P>,
  result: Decoder<R>,
  access: MemberAccess = 'authenticated',
): MethodContract<P, R> {
  return { access, params: jsonPayload(params), result: jsonPayload(result) }
}

/** 校验 6 位数字配对码。 */
function pairingCode(value: unknown): string {
  const code = text(value, 6)
  return /^[0-9]{6}$/u.test(code) ? code : invalid()
}

function pairParams(value: unknown) {
  const data = isRecord(value) ? value : undefined
  const account = text(data?.account, 128)
  if (/[\p{Cc}\p{Bidi_Control}]/u.test(account)) {
    invalid()
  }
  const code = data?.code === undefined ? undefined : pairingCode(data.code)
  return { account, ...(code === undefined ? {} : { code }) }
}

function tokenValue(value: unknown) {
  return { token: text(isRecord(value) ? value.token : undefined, 256) }
}

/** 配对结果与认证凭据使用相同的结构。 */
export const decodeCredential = tokenValue

function jobId(value: unknown) {
  return { id: text(record(value).id, 128) }
}

function listOptions(value: unknown) {
  const data = record(value)
  return {
    limit: data.limit === undefined ? undefined : integer(data.limit, 1, 1000),
    status:
      data.status === undefined
        ? undefined
        : (jobStatuses.find((item) => item === data.status) ?? invalid()),
  }
}

/** 网页 SDK 与宿主共同注册的打印扩展。 */
export const printClientContract = {
  events: {},
  id: 'client',
  methods: {
    'client.cancel': method(jobId, decodeJob),
    'client.get': method(jobId, decodeJob),
    'client.list': method(listOptions, (value) => array(value, decodeJob)),
    'client.pair': method(pairParams, tokenValue, 'negotiated'),
    'client.printers': method(empty, (value) => {
      if (!Array.isArray(value)) {
        return invalid()
      }
      return value.map((item) => {
        if (!isRecord(item)) {
          return invalid()
        }
        const { name, ...printer } = decodePrinter({ ...item, name: item.id })
        return { ...printer, id: name }
      })
    }),
    'client.submit': method(decodeSubmission, decodeJob),
  },
  version: 3,
}

/** 网页可枚举和选择的打印机。 */
export type Printer = ReturnType<
  (typeof printClientContract.methods)['client.printers']['result']['decode']
>[number]
/** 任务列表筛选条件。 */
export type ListJobsOptions = Partial<ReturnType<typeof listOptions>>

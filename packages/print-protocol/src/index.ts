import type { PrinterInfo, PrintJob, PrintRequest } from './contracts.js'

import { jobStatuses } from './contracts.js'
import { isProtocolErrorCode, ProtocolError } from './errors.js'

export type {
  JobStatus,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from './contracts.js'
export { ProtocolError } from './errors.js'
export type { ProtocolErrorCode } from './errors.js'

/** 当前 WebSocket 协议版本。 */
export const PROTOCOL_VERSION = 2
/** WebSocket 发现路径，协议版本通过 hello 校验。 */
export const SOCKET_PATH = '/v1'
/** 客户端默认监听地址。 */
export const DEFAULT_HOST = '127.0.0.1'
/** 客户端默认监听端口。 */
export const DEFAULT_PORT = 17890
/** 平台默认发现地址。 */
export const DEFAULT_URL = `ws://${DEFAULT_HOST}:${DEFAULT_PORT}${SOCKET_PATH}`
/** 单条请求最大字节数。 */
export const MAX_REQUEST_BYTES = 5 * 1024 * 1024
/** 一次性配对码的有效期。 */
export const PAIRING_TTL_MS = 120_000

/** 判断值是否为 JSON 对象。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(): never {
  throw new ProtocolError('INVALID_PARAMS')
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : invalid()
}

function text(value: unknown, min = 0, max = Infinity): string {
  return typeof value === 'string' && value.length >= min && value.length <= max
    ? value
    : invalid()
}

function integer(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : invalid()
}

function array<T>(value: unknown, parse: (item: unknown) => T): T[] {
  return Array.isArray(value)
    ? value.map((item: unknown) => parse(item))
    : invalid()
}

function empty(value: unknown): Record<string, never> {
  return Object.keys(record(value)).length === 0 ? {} : invalid()
}

/** 校验打印参数的协议结构，模板内容由宿主渲染器解释。 */
export function parsePrintRequest(value: unknown): PrintRequest {
  const request = record(value)
  const document = record(request.document)
  if (
    !Array.isArray(document.pages) ||
    document.pages.length < 1 ||
    document.pages.length > 500 ||
    document.pages.some((page: unknown) => !isRecord(page))
  ) {
    invalid()
  }
  return {
    copies: integer(request.copies, 1, 100),
    document,
    idempotencyKey: text(request.idempotencyKey, 1, 128),
    input: record(request.input),
    printerName: text(request.printerName, 1, 512),
  }
}

function job(value: unknown): PrintJob {
  const entry = record(value)
  const status = jobStatuses.find((item) => item === entry.status) ?? invalid()
  return {
    createdAt: integer(entry.createdAt),
    ...(entry.error === undefined ? {} : { error: text(entry.error) }),
    id: text(entry.id, 1, 128),
    printerName: text(entry.printerName, 1, 512),
    sequence: integer(entry.sequence),
    source: text(entry.source),
    status,
    updatedAt: integer(entry.updatedAt),
    warnings: array(entry.warnings, (item) => text(item)),
  }
}

function printer(value: unknown): PrinterInfo {
  const entry = record(value)
  return {
    description: text(entry.description),
    displayName: text(entry.displayName),
    name: text(entry.name, 1),
  }
}

function service(value: unknown) {
  const entry = record(value)
  return {
    name: text(entry.name, 1),
    protocol: integer(entry.protocol, 1),
    version: text(entry.version, 1),
  }
}

function authentication(value: unknown) {
  return { trustId: text(record(value).trustId, 1, 128) }
}

/** 全部 RPC 方法的参数与响应解码器。 */
export const methods = {
  authenticate: {
    params: (value: unknown) => {
      return { token: text(record(value).token, 1, 256) }
    },
    result: authentication,
  },
  hello: {
    params: (value: unknown) => {
      return {
        protocol: integer(record(value).protocol, 1),
      }
    },
    result: service,
  },
  'jobs.get': {
    params: (value: unknown) => {
      return { id: text(record(value).id, 1, 128) }
    },
    result: job,
  },
  'jobs.submit': {
    params: (value: unknown) => {
      return {
        request: parsePrintRequest(record(value).request),
      }
    },
    result: job,
  },
  pair: {
    params: (value: unknown) => {
      const entry = record(value)
      return {
        account: text(text(entry.account, 0, 256).trim(), 0, 128),
        code: text(entry.code, 0, 32).replace(/\s/g, ''),
      }
    },
    result: (value: unknown) => {
      return {
        ...authentication(value),
        token: text(record(value).token, 1, 256),
      }
    },
  },
  ping: {
    params: empty,
    result: (value: unknown) => {
      return { time: integer(record(value).time) }
    },
  },
  'printers.list': {
    params: empty,
    result: (value: unknown) => array(value, printer),
  },
  status: {
    params: empty,
    result: (value: unknown) => {
      const heartbeat = record(value).lastHeartbeat
      return {
        ...service(value),
        lastHeartbeat: heartbeat === null ? null : integer(heartbeat),
      }
    },
  },
} as const

/** RPC 方法名称。 */
export type Method = keyof typeof methods
/** 指定方法的请求参数。 */
export type Params<M extends Method> = ReturnType<(typeof methods)[M]['params']>
/** 指定方法的响应内容。 */
export type Result<M extends Method> = ReturnType<(typeof methods)[M]['result']>

/** 可供服务端关联请求的有效 ID。 */
export function requestId(value: unknown): string | undefined {
  if (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    value.id.length <= 128
  ) {
    return value.id
  }
  return undefined
}

/** 解析请求信封，方法参数在分派时解码。 */
export function parseRequest(value: unknown) {
  const id = requestId(value)
  if (
    !id ||
    !isRecord(value) ||
    typeof value.method !== 'string' ||
    !Object.hasOwn(value, 'params')
  ) {
    throw new ProtocolError('INVALID_REQUEST')
  }
  if (!Object.hasOwn(methods, value.method)) {
    throw new ProtocolError('METHOD_NOT_FOUND')
  }
  return { id, method: value.method as Method, params: value.params }
}

/** 当前协议返回的成功或失败信封。 */
export type Response =
  | {
      error: { code: ProtocolError['code']; message: string }
      id: string
      ok: false
    }
  | { id: string; ok: true; result: unknown }

/** 解析响应信封，成功结果由调用方按方法解码。 */
export function parseResponse(value: unknown): Response {
  const id = requestId(value)
  if (id && isRecord(value)) {
    if (
      value.ok === true &&
      Object.hasOwn(value, 'result') &&
      !Object.hasOwn(value, 'error')
    ) {
      return { id, ok: true, result: value.result }
    }
    if (
      value.ok === false &&
      !Object.hasOwn(value, 'result') &&
      isRecord(value.error) &&
      isProtocolErrorCode(value.error.code) &&
      typeof value.error.message === 'string'
    ) {
      return {
        error: { code: value.error.code, message: value.error.message },
        id,
        ok: false,
      }
    }
  }
  throw new ProtocolError('INVALID_REQUEST', 'Invalid response envelope')
}

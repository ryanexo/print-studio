import { isRecord } from './decode.js'
import { isProtocolErrorCode, ProtocolError } from './errors.js'

/**
 * 从已解码的消息提取关联 ID。即使其他字段无效，也可用此 ID 返回关联的错误响应。
 *
 * @param value - 待检查的消息。
 * @returns 长度为 1–128 的字符串 ID；缺失或无效时返回 `undefined`。
 */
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

/** 线上请求信封，方法名和参数由分派器处理。 */
export interface Request {
  /** 本次调用的关联 ID；响应带回同一值。 */
  id: string
  /** 线上方法名，由分派器查找对应的契约。 */
  method: string
  /** 尚未按具体方法解码的参数。 */
  params: unknown
}

/**
 * 校验请求信封。方法注册、访问权限和参数结构由分派器校验。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 可用于分派的请求，`params` 保持原值。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当信封结构无效时。
 * @example
 * ```ts
 * const request = parseRequest({ id: '1', method: 'ping', params: {} })
 * ```
 */
export function parseRequest(value: unknown): Request {
  const id = requestId(value)
  if (
    !id ||
    !isRecord(value) ||
    typeof value.method !== 'string' ||
    !Object.hasOwn(value, 'params')
  ) {
    throw new ProtocolError('INVALID_REQUEST')
  }

  return { id, method: value.method, params: value.params }
}

/** 与请求 ID 关联的响应。通过 `ok` 区分分支：成功时按方法解码 `result`，失败时按 `error.code` 判断原因。 */
export type Response =
  | {
      error: { code: ProtocolError['code']; message: string }
      id: string
      ok: false
    }
  | { id: string; ok: true; result: unknown }

/**
 * 校验响应信封，包括失败响应的错误码。调用方仍须按具体方法解码成功结果。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 可按 `ok` 区分的成功或失败响应。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当 ID、分支结构或错误内容无效时。
 * @example
 * ```ts
 * const response = parseResponse(payload)
 * if (!response.ok) console.log(response.error.code)
 * ```
 */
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

/** 服务端主动推送的事件信封；参数结构由事件名称约定，不与请求关联。 */
export interface EventFrame {
  /** 线上事件名称，例如 `jobs.changed`。 */
  event: string
  /** 事件参数；不携带任务内容，详情由查询方法拉取。 */
  params: unknown
}

/**
 * 校验服务端推送的事件信封。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 事件名称和参数。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当信封结构无效时。
 * @example
 * ```ts
 * const event = parseEvent(JSON.parse(text))
 * if (event.event === 'jobs.changed') refreshJobs()
 * ```
 */
export function parseEvent(value: unknown): EventFrame {
  if (
    isRecord(value) &&
    typeof value.event === 'string' &&
    value.event.length > 0 &&
    value.event.length <= 128 &&
    Object.hasOwn(value, 'params')
  ) {
    return { event: value.event, params: value.params }
  }

  throw new ProtocolError('INVALID_REQUEST', 'Invalid event envelope')
}

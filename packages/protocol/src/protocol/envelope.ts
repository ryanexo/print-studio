import { isRecord } from './decode'
import { ProtocolError } from './errors'

/**
 * 从已解码的消息提取关联 ID。即使其他字段无效，也可用此 ID 返回关联的错误响应。
 *
 * @param value - 待检查的消息。
 * @returns 长度为 1–128 的字符串 ID；缺失或无效时返回 `undefined`。
 */
export function readCorrelationId(value: unknown): string | undefined {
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

/** 线上请求帧；方法契约与访问级别由分派器处理。 */
export interface RequestFrame {
  /** 请求关联 ID；响应带回同一值，连接内由客户端保证唯一。 */
  id: string
  /** 线上方法名。 */
  method: string
  /** 尚未按具体方法解码的参数。 */
  params: unknown
}

/**
 * 校验请求帧结构。方法注册、访问权限和参数结构由分派器校验。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 可用于分派的请求，`params` 保持原值。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当信封结构无效时。
 * @example
 * ```ts
 * const frame = parseRequest(JSON.parse(text))
 * // frame: { id: 'c-1', method: 'demo.echo', params: { value: 1 } }
 * ```
 */
export function parseRequest(value: unknown): RequestFrame {
  const id = readCorrelationId(value)
  if (
    !id ||
    !isRecord(value) ||
    typeof value.method !== 'string' ||
    value.method.length === 0 ||
    value.method.length > 128 ||
    !Object.hasOwn(value, 'params')
  ) {
    throw new ProtocolError('INVALID_REQUEST')
  }

  return { id, method: value.method, params: value.params }
}

/** 线上失败响应的错误体。 */
export type ResponseError = {
  /** 线上错误码；核心码见 {@link ProtocolErrorCode}，扩展可自定义。 */
  code: string
  /** 随响应发送的说明文本。 */
  message: string
  /** 对端是否可重试该请求。 */
  retryable?: boolean
  /** 建议重试前等待的毫秒数。 */
  retryAfterMs?: number
}

/** 与请求 ID 关联的响应帧；通过 `ok` 区分分支。 */
export type ResponseFrame =
  | { error: ResponseError; id: string; ok: false }
  | { id: string; ok: true; result: unknown }

/**
 * 校验响应帧，包括失败响应的错误体。调用方仍须按具体方法解码成功结果。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 可按 `ok` 区分的成功或失败响应。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当 ID、分支结构或错误体无效时。
 * @example
 * ```ts
 * const frame = parseResponse(JSON.parse(text))
 * if (frame.ok) settle(frame.id, frame.result)
 * else fail(frame.id, frame.error)
 * ```
 */
export function parseResponse(value: unknown): ResponseFrame {
  const id = readCorrelationId(value)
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
      typeof value.error.code === 'string' &&
      value.error.code.length > 0 &&
      typeof value.error.message === 'string' &&
      (value.error.retryable === undefined ||
        typeof value.error.retryable === 'boolean') &&
      (value.error.retryAfterMs === undefined ||
        typeof value.error.retryAfterMs === 'number')
    ) {
      return {
        error: {
          code: value.error.code,
          message: value.error.message,
          retryable: value.error.retryable,
          retryAfterMs: value.error.retryAfterMs,
        },
        id,
        ok: false,
      }
    }
  }

  throw new ProtocolError('INVALID_REQUEST', 'Invalid response frame')
}

/** 服务端主动推送的事件帧；与请求无关，参数结构按事件契约校验。 */
export interface EventFrame {
  /** 线上事件名，例如 `jobs.changed`。 */
  event: string
  /** 事件参数。 */
  params: unknown
}

/**
 * 校验事件帧。未知事件名由调用方忽略。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 事件名和参数。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当帧结构无效时。
 * @example
 * ```ts
 * const frame = parseEvent(JSON.parse(text))
 * deliver(frame.event, frame.params)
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

  throw new ProtocolError('INVALID_REQUEST', 'Invalid event frame')
}

/** 控制帧操作；见 docs/protocol/message-format.md。 */
export type ControlOp = 'cancel-req' | 'ping' | 'pong'

/** 双向控制帧；不与请求关联，不产生响应（`cancel-req` 的应答是被取消请求自身的响应）。 */
export interface ControlFrame {
  /** 操作名。 */
  ctl: ControlOp
  /** `cancel-req` 时为目标请求的关联 ID。 */
  id?: string
  /** `ping` / `pong` 时的发送时刻毫秒数。 */
  t?: number
}

/**
 * 校验控制帧。未知 `ctl` 值抛出错误，由调用方按忽略处理。
 *
 * @param value - JSON 解码后的值，不是 JSON 文本。
 * @returns 控制帧；字段按操作可选。
 * @throws {@link ProtocolError}（`INVALID_REQUEST`），当操作未知或帧结构无效时。
 * @example
 * ```ts
 * const frame = parseControl(JSON.parse(text))
 * if (frame.ctl === 'ping') send(pongFrame(frame.t))
 * ```
 */
export function parseControl(value: unknown): ControlFrame {
  if (
    isRecord(value) &&
    (value.ctl === 'ping' || value.ctl === 'pong' || value.ctl === 'cancel-req')
  ) {
    const frame: ControlFrame = { ctl: value.ctl }
    if (frame.ctl === 'cancel-req') {
      const id = readCorrelationId(value)
      if (!id) {
        throw new ProtocolError('INVALID_REQUEST', 'Invalid control frame')
      }
      frame.id = id
    } else if (typeof value.t === 'number') {
      frame.t = value.t
    }
    return frame
  }

  throw new ProtocolError('INVALID_REQUEST', 'Invalid control frame')
}

/** 从已解码的值构造心跳应答帧。 */
export function pongFrame(t?: number): ControlFrame {
  return { ctl: 'pong', t }
}

/** 从已解码的值构造心跳探测帧。 */
export function pingFrame(t?: number): ControlFrame {
  return { ctl: 'ping', t }
}

/** 从已解码的值构造请求级取消帧。 */
export function cancelRequestFrame(id: string): ControlFrame {
  return { ctl: 'cancel-req', id }
}

/**
 * 解析一条已解码 JSON 消息的类别；解析顺序见 docs/protocol/message-format.md。
 *
 * @param value - JSON 解码后的值。
 * @returns 帧类别与对应帧；无法识别时类别为 `unknown`。
 */
export type ClassifiedFrame =
  | { frame: ControlFrame; kind: 'control' }
  | { frame: EventFrame; kind: 'event' }
  | { frame: RequestFrame; kind: 'request' }
  | { frame: ResponseFrame; kind: 'response' }
  | { kind: 'unknown' }

/**
 * 按协议约定顺序判定消息类别；解析失败一律归为 `unknown`，由调用方决定忽略或回错误响应。
 *
 * @param value - JSON 解码后的值。
 * @returns 帧类别；控制帧优先于响应，请求优先于事件。
 * @example
 * ```ts
 * const message = classifyFrame(JSON.parse(text))
 * switch (message.kind) {
 *   case 'request':
 *     void dispatch(message.frame)
 *     break
 *   case 'response':
 *     settle(message.frame)
 *     break
 *   case 'event':
 *     notify(message.frame)
 *     break
 *   case 'control':
 *     handleControl(message.frame)
 *     break
 *   default:
 *     break // 'unknown'：由调用方忽略或回可关联的错误响应
 * }
 * ```
 */
export function classifyFrame(value: unknown): ClassifiedFrame {
  if (isRecord(value)) {
    if (typeof value.ctl === 'string') {
      try {
        return { frame: parseControl(value), kind: 'control' }
      } catch {
        // 未知控制操作或结构无效：按规范忽略。
        return { kind: 'unknown' }
      }
    }
    if (typeof value.ok === 'boolean') {
      try {
        return { frame: parseResponse(value), kind: 'response' }
      } catch {
        return { kind: 'unknown' }
      }
    }
    if (typeof value.method === 'string') {
      try {
        return { frame: parseRequest(value), kind: 'request' }
      } catch {
        // 信封非法：回 `unknown`，连接层可按可提取的 id 返回 INVALID_REQUEST。
        return { kind: 'unknown' }
      }
    }
    if (typeof value.event === 'string') {
      try {
        return { frame: parseEvent(value), kind: 'event' }
      } catch {
        return { kind: 'unknown' }
      }
    }
  }
  return { kind: 'unknown' }
}

import type { ProtocolErrorCode } from '../protocol/errors.js'
import type { MethodAccess, Procedure } from '../protocol/procedure.js'
import type { TextTransport, TransportClose } from './transport.js'

import { parseResponse } from '../protocol/envelope.js'

/** 单条 RPC 连接的本地失败。 */
export class RpcClientError extends Error {
  /** 连接因带原因的关闭而终止时，保存适配器还原的关闭原因。 */
  readonly close?: TransportClose

  constructor(
    readonly code:
      | 'disconnected'
      | 'invalidParams'
      | 'invalidResponse'
      | 'timeout'
      | 'tooLarge',
    options?: { cause?: unknown; close?: TransportClose },
  ) {
    super(code, options)
    this.close = options?.close
  }
}

/** 对端返回的 RPC 错误。 */
export class RpcResponseError extends Error {
  constructor(
    readonly code: ProtocolErrorCode,
    message: string,
  ) {
    super(message)
  }
}

interface PendingRequest {
  complete(value: unknown): void
  reject(error: unknown): void
  timer: ReturnType<typeof setTimeout>
}

/** 已通过限制校验、等待在途名额的请求。 */
interface WaitingRequest {
  fail(error: unknown): void
  maxInFlight: number
  start(): void
}

/** 单次调用的等待时间和本地发送限制。 */
export interface RpcInvokeOptions {
  /** 序列化后的请求信封允许的最大 UTF-8 字节数；省略时不限制。 */
  maxBytes?: number
  /** 本连接允许的同时在途请求数；达到后新请求排队，名额释放后按先后顺序发出。 */
  maxInFlight?: number
  /** 发出请求后等待响应的毫秒数。 */
  timeout: number
}

/** RPC 客户端的可选事件钩子。 */
export interface RpcClientHooks {
  /**
   * 接收对端主动推送的非请求信封消息（已 JSON 解码）。
   * 无法解析的事件可抛出协议异常并结束连接；上层负责隔离业务回调。
   *
   * @param value - 解码后的事件信封，由上层按协议解析。
   */
  onEvent?(value: unknown): void
}

/** 在单条文本连接上关联 RPC 请求与响应。 */
export interface RpcClient {
  close(error: unknown): void
  invoke<Params, Result>(
    method: Procedure<string, MethodAccess, Params, Result>,
    params: NoInfer<Params>,
    options: RpcInvokeOptions,
  ): Promise<Result>
}

/**
 * 创建 RPC 客户端。连接结束时同步清理该连接的挂起和排队请求。
 *
 * @param transport - 已建立的文本连接。
 * @param onClose - 连接终止时收到本地失败。
 * @param hooks - 可选的事件钩子，接收对端主动推送的事件帧。
 * @returns 可发起调用的 RPC 客户端。
 * @example
 * ```ts
 * const client = createRpcClient(transport, console.error)
 * const result = await client.invoke(hello, { protocol: PROTOCOL_VERSION }, { timeout: 5000 })
 * ```
 */
export function createRpcClient(
  transport: TextTransport,
  onClose: (error: RpcClientError) => void,
  hooks: RpcClientHooks = {},
): RpcClient {
  const pending = new Map<string, PendingRequest>()
  const waiting: WaitingRequest[] = []
  let nextId = 0
  let closed = false
  let pumping = false

  const unsubscribe = transport.subscribe({
    close(reason) {
      const error = new RpcClientError('disconnected', { close: reason })
      if (finish(error)) {
        onClose(error)
      }
    },
    message: receive,
  })

  /** 终止请求表并释放监听。 */
  function finish(error: unknown): boolean {
    if (closed) {
      return false
    }

    closed = true
    unsubscribe()

    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(error)
    }

    pending.clear()
    for (const request of waiting.splice(0)) {
      request.fail(error)
    }
    return true
  }

  /** 关闭违反协议的连接，并通知会话管理器。 */
  function failConnection(error: RpcClientError, reason: TransportClose): void {
    if (finish(error)) {
      try {
        transport.close(reason)
      } finally {
        onClose(error)
      }
    }
  }

  /** 在途名额释放后，按先后顺序发出等待中的请求。 */
  function pump(): void {
    if (pumping) {
      return
    }

    pumping = true
    try {
      while (waiting.length > 0 && pending.size < waiting[0].maxInFlight) {
        waiting.shift()?.start()
      }
    } finally {
      pumping = false
    }
  }

  /** 发送已序列化的请求并登记超时；响应、超时和断开都会结束它在途状态。 */
  function send(
    id: string,
    text: string,
    complete: PendingRequest['complete'],
    reject: PendingRequest['reject'],
    timeout: number,
  ): void {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new RpcClientError('timeout'))
      pump()
    }, timeout)

    pending.set(id, { complete, reject, timer })

    try {
      transport.send(text)
    } catch (cause) {
      failConnection(new RpcClientError('disconnected', { cause }), {
        kind: 'internal',
        message: 'Send failed',
      })
    }
  }

  /** 路由响应，忽略已超时请求的迟到响应，并把事件帧交给上层钩子。 */
  function receive(text: string): void {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch (cause) {
      failConnection(new RpcClientError('invalidResponse', { cause }), {
        kind: 'protocol',
        message: 'Invalid response',
      })
      return
    }
    // 不带请求 ID 的事件帧属于服务端推送，由上层按协议解析。
    if (
      hooks.onEvent &&
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      'event' in value &&
      !('id' in value)
    ) {
      try {
        hooks.onEvent(value)
      } catch (cause) {
        failConnection(new RpcClientError('invalidResponse', { cause }), {
          kind: 'protocol',
          message: 'Invalid event',
        })
      }
      return
    }

    try {
      const response = parseResponse(value)
      const request = pending.get(response.id)
      if (!request) {
        return
      }

      clearTimeout(request.timer)
      pending.delete(response.id)

      if (response.ok) {
        request.complete(response.result)
      } else {
        request.reject(
          new RpcResponseError(response.error.code, response.error.message),
        )
      }

      pump()
    } catch (cause) {
      failConnection(new RpcClientError('invalidResponse', { cause }), {
        kind: 'protocol',
        message: 'Invalid response',
      })
    }
  }

  return {
    close(error) {
      if (finish(error)) {
        transport.close()
      }
    },
    async invoke<Params, Result>(
      method: Procedure<string, MethodAccess, Params, Result>,
      params: NoInfer<Params>,
      options: RpcInvokeOptions,
    ) {
      if (closed) {
        throw new RpcClientError('disconnected')
      }

      let id: string
      let text: string
      try {
        id = String(nextId++)
        text = JSON.stringify({
          id,
          method: method.name,
          params: method.params(params),
        })
      } catch (cause) {
        throw new RpcClientError('invalidParams', { cause })
      }

      if (
        options.maxBytes !== undefined &&
        new TextEncoder().encode(text).byteLength > options.maxBytes
      ) {
        throw new RpcClientError('tooLarge')
      }

      return new Promise<Result>((resolve, reject) => {
        function deliver(value: unknown): void {
          try {
            resolve(method.result(value))
          } catch (cause) {
            const error = new RpcClientError('invalidResponse', { cause })
            reject(error)
            failConnection(error, {
              kind: 'protocol',
              message: 'Invalid result',
            })
          }
        }

        waiting.push({
          fail: reject,
          maxInFlight: options.maxInFlight ?? Infinity,
          start() {
            send(id, text, deliver, reject, options.timeout)
          },
        })
        pump()
      })
    },
  }
}

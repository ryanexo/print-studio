import type { ProtocolErrorCode } from '../protocol/errors.js'
import type { MethodAccess, Procedure } from '../protocol/procedure.js'
import type { TextTransport, TransportClose } from './transport.js'

import { parseResponse } from '../protocol/envelope.js'

/** 单条 RPC 连接的本地失败。 */
export class RpcClientError extends Error {
  constructor(
    readonly code: 'disconnected' | 'invalidResponse' | 'timeout',
    cause?: unknown,
  ) {
    super(code, { cause })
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

/** 在单条文本连接上关联 RPC 请求与响应。 */
export interface RpcClient {
  close(error: unknown): void
  invoke<Params, Result>(
    method: Procedure<string, MethodAccess, Params, Result>,
    params: NoInfer<Params>,
    timeout?: number,
  ): Promise<Result>
}

/** 创建 RPC 客户端。连接结束时同步清理该连接的挂起请求。 */
export function createRpcClient(
  transport: TextTransport,
  onClose: (error: RpcClientError) => void,
): RpcClient {
  const pending = new Map<string, PendingRequest>()
  let nextId = 0
  let closed = false

  const unsubscribe = transport.subscribe({
    close() {
      const error = new RpcClientError('disconnected')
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

  /** 路由响应，并忽略已超时请求的迟到响应。 */
  function receive(text: string): void {
    try {
      const response = parseResponse(JSON.parse(text))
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
    } catch (cause) {
      failConnection(new RpcClientError('invalidResponse', cause), {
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
    async invoke(method, params, timeout = 15_000) {
      if (closed) {
        throw new RpcClientError('disconnected')
      }

      const id = String(nextId++)
      const text = JSON.stringify({
        id,
        method: method.name,
        params: method.params(params),
      })

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new RpcClientError('timeout'))
        }, timeout)

        pending.set(id, {
          complete(value) {
            try {
              resolve(method.result(value))
            } catch (cause) {
              const error = new RpcClientError('invalidResponse', cause)
              reject(error)
              failConnection(error, {
                kind: 'protocol',
                message: 'Invalid result',
              })
            }
          },
          reject,
          timer,
        })

        try {
          transport.send(text)
        } catch (cause) {
          failConnection(new RpcClientError('disconnected', cause), {
            kind: 'internal',
            message: 'Send failed',
          })
        }
      })
    },
  }
}

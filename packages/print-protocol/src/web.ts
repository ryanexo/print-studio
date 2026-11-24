import type {
  Method,
  Params,
  PrintRequest,
  ProtocolErrorCode,
  Result,
} from './index.js'

import {
  DEFAULT_URL,
  methods,
  PAIRING_TTL_MS,
  parseResponse,
  PROTOCOL_VERSION,
} from './index.js'

/** 网页端连接状态。 */
export type ConnectionState =
  'connected' | 'connecting' | 'disconnected' | 'pairing-required'

/** 平台可指定发现地址及凭据存储，默认连接本机固定端口。 */
export interface DesktopClientOptions {
  /** 断线后自动重连，默认为 `true`。 */
  autoReconnect?: boolean
  /** 保存配对凭据的存储，默认为当前来源的 `localStorage`。 */
  storage?: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>
  /** 桌面客户端的 WebSocket 地址。 */
  url?: string
}

/** 当前连接状态的只读快照。 */
export interface ConnectionSnapshot {
  /** 最近一次连接错误；连接成功后清除。 */
  lastError: null | string
  /** 最近一次成功心跳的时间戳。 */
  lastHeartbeat: null | number
  /** 连接及配对状态。 */
  state: ConnectionState
  /** 当前 WebSocket 地址。 */
  url: string
}

/** WebSocket 请求失败。 */
export class DesktopClientError extends Error {}

/** 客户端明确拒绝的请求。 */
export class DesktopClientResponseError extends DesktopClientError {
  constructor(
    readonly code: ProtocolErrorCode,
    message: string,
  ) {
    super(message)
  }
}

const messages = {
  alreadyPaired: 'Already paired',
  disconnected: 'Desktop client disconnected',
  disposed: 'Connection was disposed',
  invalidResponse: 'Invalid desktop response',
  notConnected: 'Desktop client is not connected',
  pairingRequired: 'Pairing required',
  protocolMismatch: 'Unsupported protocol version',
  timeout: 'Request timed out',
  unavailable: 'Desktop client is unavailable',
}

/** 本地连接错误的消息键，可由界面翻译。 */
export type ConnectionMessage = keyof typeof messages

/**
 * 创建支持自动重连与持久信任的无界面网页客户端。
 *
 * @param options - 地址、凭据存储和重连选项。
 * @param message - 本地连接错误的消息转换。
 * @returns 连接实例；使用完毕后调用 `dispose()`。
 *
 * @example
 * ```ts
 * const client = createDesktopClient()
 * await client.connect()
 * console.log(client.getStatus())
 * client.dispose()
 * ```
 */
export function createDesktopClient(
  options: DesktopClientOptions = {},
  message: (key: ConnectionMessage) => string = (key) => messages[key],
) {
  const storage =
    options.storage ??
    (typeof window !== 'undefined' ? window.localStorage : undefined)
  const url = options.url ?? DEFAULT_URL
  const tokenKey = `print-studio:desktop-token:${url}`
  let token = storage?.getItem(tokenKey) ?? undefined
  let socket: undefined | WebSocket
  let opening: Promise<void> | undefined
  let reconnecting: Promise<void> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let manualReconnect = false
  let disposed = false
  let nextId = 0
  let snapshot: ConnectionSnapshot = {
    lastError: null,
    lastHeartbeat: null,
    state: 'disconnected',
    url,
  }
  const pending = new Map<
    string,
    {
      reject: (error: unknown) => void
      resolve: (value: unknown) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()
  const listeners = new Set<(snapshot: ConnectionSnapshot) => void>()

  function update(patch: Partial<ConnectionSnapshot>): void {
    snapshot = { ...snapshot, ...patch }
    for (const listener of listeners) {
      listener({ ...snapshot })
    }
  }

  function send<M extends Method>(
    method: M,
    params: Params<M>,
    timeout = 15000,
  ): Promise<Result<M>> {
    const connection = socket
    if (!connection || connection.readyState !== WebSocket.OPEN) {
      return Promise.reject(new DesktopClientError(message('notConnected')))
    }
    const id = `${Date.now()}-${nextId++}`
    return new Promise<Result<M>>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new DesktopClientError(message('timeout')))
      }, timeout)
      pending.set(id, {
        reject,
        resolve: (value) => {
          try {
            resolve(methods[method].result(value) as Result<M>)
          } catch {
            reject(new DesktopClientError(message('invalidResponse')))
            connection.close(1002, 'Invalid result')
          }
        },
        timer,
      })
      try {
        connection.send(
          JSON.stringify({
            id,
            method,
            params: methods[method].params(params),
          }),
        )
      } catch (error) {
        clearTimeout(timer)
        pending.delete(id)
        reject(error)
      }
    })
  }

  function scheduleReconnect(): void {
    if (
      !disposed &&
      !manualReconnect &&
      options.autoReconnect !== false &&
      !retry
    ) {
      retry = setTimeout(() => {
        retry = undefined
        void connect().catch(() => undefined)
      }, 3000)
    }
  }

  function connect(): Promise<void> {
    if (disposed) {
      return Promise.reject(new DesktopClientError(message('disposed')))
    }
    if (opening) {
      return opening
    }
    if (socket && socket.readyState === WebSocket.OPEN) {
      return Promise.resolve()
    }
    if (socket && socket.readyState !== WebSocket.CLOSED) {
      const current = socket
      return new Promise<void>((resolve) => {
        current.addEventListener('close', () => resolve(), { once: true })
      }).then(connect)
    }
    if (retry) {
      clearTimeout(retry)
      retry = undefined
    }
    update({ lastError: null, state: 'connecting' })
    let connection: WebSocket
    try {
      connection = new WebSocket(url)
    } catch (error) {
      update({
        lastError: error instanceof Error ? error.message : String(error),
        state: 'disconnected',
      })
      scheduleReconnect()
      return Promise.reject(error)
    }
    socket = connection
    opening = new Promise<void>((resolve, reject) => {
      let settled = false
      const timeout = setTimeout(() => connection.close(), 10000)
      connection.onopen = () => {
        void (async () => {
          try {
            if (disposed) {
              throw new DesktopClientError(message('disposed'))
            }
            const service = await send('hello', { protocol: PROTOCOL_VERSION })
            if (service.protocol !== PROTOCOL_VERSION) {
              throw new DesktopClientError(message('protocolMismatch'))
            }
            if (token) {
              try {
                await send('authenticate', { token })
                if (disposed) {
                  throw new DesktopClientError(message('disposed'))
                }
                update({ state: 'connected' })
              } catch (error) {
                if (
                  error instanceof DesktopClientResponseError &&
                  error.code === 'AUTHENTICATION_FAILED'
                ) {
                  token = undefined
                  storage?.removeItem(tokenKey)
                  update({ state: 'pairing-required' })
                } else {
                  throw error
                }
              }
            } else {
              if (disposed) {
                throw new DesktopClientError(message('disposed'))
              }
              update({ state: 'pairing-required' })
            }
            if (disposed || connection.readyState !== WebSocket.OPEN) {
              throw new DesktopClientError(message('disconnected'))
            }
            heartbeat = setInterval(() => {
              if (snapshot.state === 'connected') {
                void send('ping', {})
                  .then((result) => {
                    if (!disposed) {
                      update({ lastHeartbeat: result.time })
                    }
                  })
                  .catch(() => connection.close())
              }
            }, 15000)
            settled = true
            clearTimeout(timeout)
            resolve()
          } catch (error) {
            clearTimeout(timeout)
            if (!disposed) {
              update({
                lastError:
                  error instanceof Error ? error.message : String(error),
              })
            }
            connection.close()
            if (!settled) {
              settled = true
              reject(error)
            }
          }
        })()
      }
      connection.onmessage = (event) => {
        try {
          const response = parseResponse(JSON.parse(String(event.data)))
          const request = pending.get(response.id)
          if (!request) {
            return
          }
          clearTimeout(request.timer)
          pending.delete(response.id)
          if (!response.ok) {
            request.reject(
              new DesktopClientResponseError(
                response.error.code,
                response.error.message,
              ),
            )
          } else {
            request.resolve(response.result)
          }
        } catch {
          connection.close(1002, 'Invalid response')
        }
      }
      connection.onerror = () => {
        if (!settled) {
          settled = true
          clearTimeout(timeout)
          const error = new DesktopClientError(message('unavailable'))
          if (!disposed) {
            update({ lastError: error.message })
          }
          reject(error)
        }
      }
      connection.onclose = () => {
        clearTimeout(timeout)
        if (socket !== connection) {
          return
        }
        if (heartbeat) {
          clearInterval(heartbeat)
          heartbeat = undefined
        }
        socket = undefined
        for (const request of pending.values()) {
          clearTimeout(request.timer)
          request.reject(new DesktopClientError(message('disconnected')))
        }
        pending.clear()
        if (!disposed) {
          update({
            lastError: snapshot.lastError ?? message('disconnected'),
            state: 'disconnected',
          })
        }
        if (!settled) {
          settled = true
          reject(new DesktopClientError(message('unavailable')))
        }
        scheduleReconnect()
      }
    }).finally(() => {
      opening = undefined
    })
    return opening
  }

  async function authorized<M extends Method>(
    method: M,
    params: Params<M>,
  ): Promise<Result<M>> {
    await connect()
    if (snapshot.state !== 'connected') {
      throw new DesktopClientError(message('pairingRequired'))
    }
    return send(method, params)
  }

  function reconnect(): Promise<void> {
    if (disposed) {
      return Promise.reject(new DesktopClientError(message('disposed')))
    }
    if (reconnecting) {
      return reconnecting
    }
    if (retry) {
      clearTimeout(retry)
      retry = undefined
    }
    const current = socket
    if (!current || current.readyState === WebSocket.CLOSED) {
      return connect()
    }
    const previousOpening = opening
    manualReconnect = true
    reconnecting = new Promise<void>((resolve) => {
      current.addEventListener('close', () => resolve(), { once: true })
      current.close()
    })
      .then(async () => {
        await previousOpening?.catch(() => undefined)
        manualReconnect = false
        return connect()
      })
      .finally(() => {
        manualReconnect = false
        reconnecting = undefined
      })
    return reconnecting
  }

  return {
    /** 发现本地服务并恢复已有的配对凭据。 */
    connect,
    /** 关闭连接、停止自动重连并清理订阅。 */
    dispose() {
      if (disposed) {
        return
      }
      disposed = true
      if (retry) {
        clearTimeout(retry)
      }
      if (heartbeat) {
        clearInterval(heartbeat)
      }
      for (const request of pending.values()) {
        clearTimeout(request.timer)
        request.reject(new DesktopClientError(message('disposed')))
      }
      pending.clear()
      update({ state: 'disconnected' })
      socket?.close()
      listeners.clear()
    },
    /** 查询当前信任关系下的打印任务。 */
    getJob(id: string) {
      return authorized('jobs.get', { id })
    },
    /** 读取已认证的服务信息及服务端心跳。 */
    getRemoteStatus() {
      return authorized('status', {})
    },
    /** 读取当前连接快照。 */
    getStatus(): ConnectionSnapshot {
      return { ...snapshot }
    },
    /** 枚举客户端可用的系统打印机。 */
    listPrinters() {
      return authorized('printers.list', {})
    },
    /** 使用客户端的一次性配对码建立持久信任。 */
    async pair(code: string, account = '') {
      await connect()
      if (snapshot.state !== 'pairing-required') {
        throw new DesktopClientError(message('alreadyPaired'))
      }
      const result = await send(
        'pair',
        { account, code },
        PAIRING_TTL_MS + 5000,
      )
      if (disposed) {
        throw new DesktopClientError(message('disposed'))
      }
      token = result.token
      try {
        storage?.setItem(tokenKey, token)
      } finally {
        update({ state: 'connected' })
      }
      return { trustId: result.trustId }
    },
    /** 发送心跳并返回客户端时间戳。 */
    async ping() {
      const result = await authorized('ping', {})
      if (disposed) {
        throw new DesktopClientError(message('disposed'))
      }
      update({ lastHeartbeat: result.time })
      return result.time
    },
    /** 立即断开并重新连接。 */
    reconnect,
    /** 向客户端提交打印任务。 */
    submit(request: PrintRequest) {
      return authorized('jobs.submit', { request })
    },
    /** 订阅状态变化，立即通知一次并返回取消函数。 */
    subscribe(listener: (snapshot: ConnectionSnapshot) => void): () => void {
      if (disposed) {
        throw new DesktopClientError(message('disposed'))
      }
      listeners.add(listener)
      listener({ ...snapshot })
      return () => listeners.delete(listener)
    },
  }
}

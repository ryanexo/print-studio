import type { ServiceLimits } from '../../protocol/limits.js'
import type { PrintPayload } from '../../protocol/print.js'
import type { MethodAccess, Procedure } from '../../protocol/procedure.js'
import type { RpcClient } from '../../rpc/client.js'
import type { TextTransport } from '../../rpc/transport.js'
import type { ConnectionMessage } from './errors.js'
import type {
  ClientTimingOptions,
  ConnectionSnapshot,
  DesktopClient,
  DesktopSessionOptions,
  PrintOptions,
} from './types.js'

import { getJob, reserveJob, submitJob } from '../../protocol/methods/jobs.js'
import { listPrinters, selectPrinter } from '../../protocol/methods/printers.js'
import {
  authenticate,
  hello,
  pair,
  ping,
  status,
} from '../../protocol/methods/session.js'
import { parsePrintPayload } from '../../protocol/print.js'
import { PROTOCOL_VERSION } from '../../protocol/version.js'
import { createRpcClient, RpcClientError } from '../../rpc/client.js'
import { createErrorReporter } from '../diagnostics.js'
import { PAIRING_TTL_MS, PRINTER_SELECTION_TTL_MS } from '../session-policy.js'
import { createCredentials } from './credentials.js'
import {
  defaultMessage,
  DesktopClientError,
  DesktopClientResponseError,
  toDesktopError,
} from './errors.js'
import { createPrinters } from './printers.js'

interface Attempt {
  controller: AbortController
  heartbeat?: ReturnType<typeof setTimeout>
  ready: Promise<ReadySession>
  rpc?: RpcClient
  timeout?: ReturnType<typeof setTimeout>
}

interface ReadySession {
  attempt: Attempt
  rpc: RpcClient
}

const DEFAULT_TIMING: ClientTimingOptions = {
  connectTimeoutMs: 10_000,
  heartbeatIntervalMs: 15_000,
  maxReconnectDelayMs: 30_000,
  pairingTimeoutMs: PAIRING_TTL_MS + 5000,
  reconnectDelayMs: 3000,
  requestTimeoutMs: 15_000,
}

/**
 * 创建使用自定义文本连接的桌面打印客户端。SDK 负责协议协商、认证、心跳和可选重连，适配器负责收发消息。
 *
 * @param options - 传输工厂、连接地址，以及可选的凭据存储和诊断回调。
 * @returns 尚未连接的会话句柄；主动调用 `connect()` 或由操作按需连接，使用完毕后调用 `dispose()`。
 * @example
 * ```ts
 * const client = createDesktopSession({ url, openTransport })
 * const unsubscribe = client.subscribe(({ state }) => console.log(state))
 * try {
 *   await client.connect()
 * } finally {
 *   unsubscribe()
 *   client.dispose()
 * }
 * ```
 */
export function createDesktopSession(
  options: DesktopSessionOptions,
): DesktopClient {
  const message = options.message ?? defaultMessage
  const timing = { ...DEFAULT_TIMING, ...options.timing }
  for (const value of Object.values(timing)) {
    if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
      throw new RangeError(
        'Client timing values must be positive timer intervals',
      )
    }
  }
  if (timing.maxReconnectDelayMs < timing.reconnectDelayMs) {
    throw new RangeError(
      'Client maxReconnectDelayMs must not be less than reconnectDelayMs',
    )
  }

  const report = createErrorReporter(options.onError)
  const credentials = createCredentials(options.credentials, report)
  const listeners = new Set<(snapshot: ConnectionSnapshot) => void>()

  let attempt: Attempt | undefined
  let failures = 0
  let reconnecting: Promise<void> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let snapshot: ConnectionSnapshot = {
    lastClose: null,
    lastError: null,
    lastHeartbeat: null,
    limits: null,
    state: 'disconnected',
    url: options.url,
  }

  /** 构造本地化的连接失败。 */
  function failure(code: ConnectionMessage): DesktopClientError {
    return new DesktopClientError(message(code))
  }

  /** 隔离每个订阅者的异常，向其他订阅者继续发布快照。 */
  function notify(
    listener: (value: ConnectionSnapshot) => void,
    value: ConnectionSnapshot,
  ): void {
    try {
      listener(copySnapshot(value))
    } catch (error) {
      report(error)
    }
  }

  /** 返回服务限制的隔离副本，避免监听器修改其他调用方看到的数值。 */
  function copyLimits(value: ServiceLimits): ServiceLimits {
    if (value.print) {
      return { ...value, print: { ...value.print } }
    }

    return { ...value }
  }

  /** 返回隔离的连接状态，避免监听器修改其他调用方看到的限制和关闭原因。 */
  function copySnapshot(value: ConnectionSnapshot): ConnectionSnapshot {
    return {
      ...value,
      lastClose: value.lastClose ? { ...value.lastClose } : null,
      limits: value.limits ? copyLimits(value.limits) : null,
    }
  }

  /** 发布会话快照，保留本轮通知的状态。 */
  function update(patch: Partial<ConnectionSnapshot>): void {
    const value = { ...snapshot, ...patch }
    snapshot = value
    const subscribers = [...listeners]

    for (const listener of subscribers) {
      if (snapshot !== value) {
        break
      }

      notify(listener, value)
    }
  }

  /** 取消计划中的自动重连。 */
  function clearRetry(): void {
    clearTimeout(retry)
    retry = undefined
  }

  /** 清理指定连接的资源，旧连接的回调不会更新新会话。 */
  function stop(current: Attempt, error: unknown, shouldRetry: boolean): void {
    if (current !== attempt) {
      return
    }

    const previousSnapshot = snapshot
    attempt = undefined
    clearTimeout(current.timeout)
    clearTimeout(current.heartbeat)
    current.controller.abort(error)

    try {
      current.rpc?.close(error)
    } catch (cause) {
      report(cause)
    }

    if (snapshot !== previousSnapshot) {
      return
    }

    const detail = error instanceof Error ? error.message : String(error)
    update({
      lastClose:
        error instanceof DesktopClientError ? (error.close ?? null) : null,
      lastError: shouldRetry && !disposed ? detail : null,
      lastHeartbeat: null,
      limits: null,
      state: 'disconnected',
    })

    if (
      shouldRetry &&
      !attempt &&
      !disposed &&
      retry === undefined &&
      options.autoReconnect !== false
    ) {
      // 连续失败时间隔逐次翻倍，服务长期不可达时降低重试频率。
      const delay = Math.min(
        timing.reconnectDelayMs * 2 ** failures,
        timing.maxReconnectDelayMs,
      )
      failures += 1
      retry = setTimeout(() => {
        retry = undefined
        void ready().catch(() => {
          /* 连接失败已发布到快照。 */
        })
      }, delay)
    }
  }

  /** 检查异步结果仍属于当前会话。 */
  function assertActive(current: Attempt): void {
    current.controller.signal.throwIfAborted()
  }

  /** 调用 RPC，按握手取得的限制约束发送，并转换公开错误类型。 */
  async function invoke<Params, Result>(
    rpc: RpcClient,
    procedure: Procedure<string, MethodAccess, Params, Result>,
    params: NoInfer<Params>,
    timeout?: number,
  ): Promise<Result> {
    try {
      return await rpc.invoke(procedure, params, {
        maxBytes: snapshot.limits?.maxMessageBytes,
        maxInFlight: snapshot.limits?.maxInFlightRequests,
        timeout: timeout ?? timing.requestTimeoutMs,
      })
    } catch (error) {
      throw toDesktopError(error, message)
    }
  }

  /** 在上一轮心跳完成后安排下一轮。 */
  function scheduleHeartbeat(current: Attempt, rpc: RpcClient): void {
    current.heartbeat = setTimeout(() => {
      void beat({ attempt: current, rpc }).then(
        () => {
          if (attempt === current) {
            scheduleHeartbeat(current, rpc)
          }
        },
        (error) => stop(current, error, true),
      )
    }, timing.heartbeatIntervalMs)
  }

  /** 发送并记录当前会话的心跳。 */
  async function beat(current: ReadySession): Promise<number> {
    const result = await invoke(current.rpc, ping, {})
    assertActive(current.attempt)
    update({ lastHeartbeat: result.time })
    return result.time
  }

  /** 等待连接或中止；延迟完成的连接立即关闭。 */
  function openTransport(current: Attempt): Promise<TextTransport> {
    const signal = current.controller.signal
    return new Promise((resolve, reject) => {
      let settled = false
      function abort(): void {
        settled = true
        reject(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
      Promise.resolve()
        .then(() => {
          signal.throwIfAborted()
          return options.openTransport(signal)
        })
        .then(
          (transport) => {
            signal.removeEventListener('abort', abort)
            if (settled || signal.aborted) {
              transport.close()
              return
            }
            settled = true
            resolve(transport)
          },
          (error: unknown) => {
            signal.removeEventListener('abort', abort)
            if (!settled) {
              settled = true
              reject(error)
            }
          },
        )
        .catch(report)
    })
  }

  /** 打开传输并完成协议握手及认证恢复。 */
  async function open(current: Attempt): Promise<ReadySession> {
    try {
      assertActive(current)
      const transport = await openTransport(current)

      if (current.controller.signal.aborted) {
        transport.close()
        assertActive(current)
      }

      let rpc: RpcClient
      try {
        rpc = createRpcClient(transport, (error) => {
          stop(current, toDesktopError(error, message), true)
        })
      } catch (error) {
        try {
          transport.close()
        } catch (cause) {
          report(cause)
        }
        throw error
      }
      current.rpc = rpc

      const service = await invoke(rpc, hello, { protocol: PROTOCOL_VERSION })
      assertActive(current)
      if (service.protocol !== PROTOCOL_VERSION) {
        throw failure('protocolMismatch')
      }

      // 握手成功说明服务可达，之后的断线从初始间隔开始重连。
      failures = 0

      const token = credentials.read()
      assertActive(current)

      if (token) {
        try {
          await invoke(rpc, authenticate, { token })
          assertActive(current)
          scheduleHeartbeat(current, rpc)
          update({ limits: service.limits, state: 'connected' })
          assertActive(current)
          return { attempt: current, rpc }
        } catch (error) {
          if (
            !(error instanceof DesktopClientResponseError) ||
            error.code !== 'AUTHENTICATION_FAILED'
          ) {
            throw error
          }

          assertActive(current)
          credentials.clear()
          assertActive(current)
        }
      }

      update({ limits: service.limits, state: 'pairing-required' })
      assertActive(current)
      return { attempt: current, rpc }
    } catch (error) {
      const failure = toDesktopError(error, message)
      stop(current, failure, true)
      throw failure
    } finally {
      clearTimeout(current.timeout)
    }
  }

  /** 复用当前连接或启动一次新的连接尝试。 */
  function ready(): Promise<ReadySession> {
    if (disposed) {
      return Promise.reject(failure('disposed'))
    }

    if (attempt) {
      return attempt.ready
    }

    clearRetry()
    const opening: Promise<ReadySession> = Promise.resolve().then(() =>
      open(current),
    )
    const current: Attempt = {
      controller: new AbortController(),
      ready: opening,
    }
    attempt = current
    current.timeout = setTimeout(
      () => stop(current, failure('timeout'), true),
      timing.connectTimeoutMs,
    )
    update({ lastClose: null, lastError: null, state: 'connecting' })
    return opening
  }

  /** 等待可用的认证会话。 */
  async function authorized(): Promise<ReadySession> {
    const current = await ready()
    assertActive(current.attempt)
    if (snapshot.state !== 'connected') {
      throw failure('pairingRequired')
    }

    return current
  }

  /** 执行已认证的打印操作。 */
  async function request<Params, Result>(
    procedure: Procedure<string, 'authenticated', Params, Result>,
    params: NoInfer<Params>,
  ): Promise<Result> {
    const current = await authorized()
    return invoke(current.rpc, procedure, params)
  }

  /** 为一次提交建立完整协议请求。 */
  function preparePrint(
    options: PrintOptions,
    printerName: string,
  ): PrintPayload {
    try {
      if (Object.hasOwn(options, 'idempotencyKey')) {
        throw new Error('Unsupported print option')
      }
      const payload = parsePrintPayload({
        copies: options.copies ?? 1,
        document: options.template,
        input: options.input,
        printerName,
      })
      // 固定首次提交与重试使用的 JSON 内容。
      const serialized = JSON.stringify(payload)
      return parsePrintPayload(JSON.parse(serialized))
    } catch (cause) {
      throw new DesktopClientError(message('invalidParams'), { cause })
    }
  }

  /** 使用桌面签发的令牌提交，并在传输失败时复用同一令牌重试一次。 */
  async function submitPrepared(current: ReadySession, request: PrintPayload) {
    const { token } = await invoke(current.rpc, reserveJob, {})
    assertActive(current.attempt)
    try {
      return await invoke(current.rpc, submitJob, { request, token })
    } catch (error) {
      if (
        !(error instanceof DesktopClientError) ||
        !(error.cause instanceof RpcClientError) ||
        (error.cause.code !== 'disconnected' &&
          error.cause.code !== 'timeout') ||
        (current.attempt.controller.signal.aborted &&
          options.autoReconnect === false)
      ) {
        throw error
      }
      const next = current.attempt.controller.signal.aborted
        ? await authorized()
        : current
      return invoke(next.rpc, submitJob, { request, token })
    }
  }

  /** 向指定打印机提交任务。 */
  async function submitToPrinter(printerName: string, options: PrintOptions) {
    const printRequest = preparePrint(options, printerName)
    const current = await authorized()
    return submitPrepared(current, printRequest)
  }

  return {
    async connect() {
      await ready()
    },
    dispose() {
      if (disposed) {
        return
      }

      disposed = true
      clearRetry()
      if (attempt) {
        stop(attempt, failure('disposed'), false)
      }

      listeners.clear()
    },
    getJob(id) {
      return request(getJob, { id })
    },
    async getRemoteStatus() {
      const current = await authorized()
      const result = await invoke(current.rpc, status, {})
      assertActive(current.attempt)
      update({ limits: result.limits })
      assertActive(current.attempt)
      return result
    },
    getStatus() {
      return copySnapshot(snapshot)
    },
    async listPrinters() {
      const printers = await request(listPrinters, {})
      return createPrinters(printers, submitToPrinter)
    },
    async pair(code, account = '') {
      const current = await ready()
      assertActive(current.attempt)
      if (snapshot.state !== 'pairing-required') {
        throw failure('alreadyPaired')
      }

      const result = await invoke(
        current.rpc,
        pair,
        { account, code },
        timing.pairingTimeoutMs,
      )
      assertActive(current.attempt)
      const persisted = credentials.write(result.token)
      assertActive(current.attempt)
      scheduleHeartbeat(current.attempt, current.rpc)
      update({ state: 'connected' })
      return { persisted, trustId: result.trustId }
    },
    async ping() {
      const current = await authorized()
      return beat(current)
    },
    reconnect() {
      if (disposed) {
        return Promise.reject(failure('disposed'))
      }

      reconnecting ??= Promise.resolve()
        .then(async () => {
          clearRetry()
          if (attempt) {
            stop(attempt, failure('disconnected'), false)
          }
          await ready()
        })
        .finally(() => {
          reconnecting = undefined
        })

      return reconnecting
    },
    async submit(options) {
      const printRequest = preparePrint(options, 'pending')
      const current = await authorized()
      const printers = await invoke(current.rpc, listPrinters, {})
      assertActive(current.attempt)
      let printer = printers.find((entry) => entry.isDefault)
      if (!printer) {
        printer = await invoke(
          current.rpc,
          selectPrinter,
          {},
          PRINTER_SELECTION_TTL_MS + 5000,
        )
        assertActive(current.attempt)
      }
      return submitPrepared(current, {
        ...printRequest,
        printerName: printer.name,
      })
    },
    subscribe(listener) {
      if (disposed) {
        throw failure('disposed')
      }

      listeners.add(listener)
      notify(listener, snapshot)

      return () => {
        listeners.delete(listener)
      }
    },
  }
}

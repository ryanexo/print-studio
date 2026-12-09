import type { Client, ClientState } from '@printstack/protocol'

import { createWebSocketOpener, ProtocolError } from '@printstack/protocol'

import type { DesktopInfo, DesktopInfoKey } from '../contracts'
import type { MethodParams, MethodResult } from '../contracts/method'
import type {
  PrintClientEvents,
  PrintClientMiddlewareStages,
  PrintClientOptions,
  PrintClientState,
  PrintClientTestOptions,
} from './types'

import {
  desktopUpdateContract,
  pairingContract,
  printClientContract,
} from '../contracts'
import { isPairingCode } from '../contracts/pairing'
import { createCredentialStore } from './credentials'
import { failure, PrintClientError } from './error'
import { createClientExtensions } from './extensions'
import { readDesktopInfo, testPrintConnection } from './probe'
import { createProtocolClient, wrapOpener } from './protocol-client'

type Methods = typeof desktopUpdateContract.methods &
  typeof pairingContract.methods &
  typeof printClientContract.methods
type RequestOptions = NonNullable<Parameters<Client['request']>[2]>
const pairingTimeoutMs = 120_000

/** 可取消地等待共享授权或用户交互，保留原 Promise 的结果处理。 */
function waitForAuthorization<T>(
  pending: Promise<T>,
  signal?: AbortSignal,
  abortReason: () => unknown = () => new ProtocolError('REQUEST_CANCELLED'),
): Promise<T> {
  if (!signal) {
    return pending
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(abortReason())
    if (signal.aborted) {
      abort()
    } else {
      signal.addEventListener('abort', abort, { once: true })
    }
    pending.then(
      (result) => {
        signal.removeEventListener('abort', abort)
        resolve(result)
      },
      (error) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      },
    )
  })
}

export function createPrintSession(
  options: PrintClientOptions & { account: string; url: string },
) {
  const credentials = createCredentialStore(options)
  const extensions = createClientExtensions()
  let authorized = false
  let disposed = false
  let lifetime = new AbortController()
  const disposal = new AbortController()
  let session = new AbortController()
  let implicit: Promise<void> | undefined
  let authorization: Promise<void> | undefined
  let explicit: undefined | { code: string; pending: Promise<void> }
  let announced: PrintClientState = 'disconnected'
  const protocol = createProtocolClient({
    autoReconnect: true,
    extensions: [printClientContract, pairingContract, desktopUpdateContract],
    maxSendBufferBytes: options.maxSendBufferBytes,
    open: wrapOpener(options.open ?? createWebSocketOpener(options.url)),
    async prepareSession({ authenticate, extensionVersions, signal }) {
      authorized = false
      if (
        extensionVersions[printClientContract.id] !==
        printClientContract.version
      ) {
        return
      }
      const token = credentials.read()
      if (!token) {
        return
      }
      try {
        await authenticate({ token })
        signal.throwIfAborted()
        authorized = true
      } catch (error) {
        signal.throwIfAborted()
        if (
          !(error instanceof ProtocolError) ||
          error.code !== 'AUTHENTICATION_FAILED'
        ) {
          throw error
        }
        credentials.clear()
      }
    },
    timers: options.timers,
  })

  function state(): PrintClientState {
    switch (protocol.state) {
      case 'connecting':
      case 'reconnecting':
        return protocol.state
      case 'ready':
        return authorized ? 'ready' : 'authorization-required'
      default:
        return 'disconnected'
    }
  }

  function notify(): void {
    const next = state()
    if (next === announced) {
      return
    }
    announced = next
    extensions.emit('state.changed', next, () => state() === next)
  }

  function connectionChanged(next: ClientState): void {
    if (next !== 'ready') {
      authorized = false
      implicit = undefined
      authorization = undefined
      if (next !== 'connecting') {
        explicit = undefined
      }
      session.abort(new PrintClientError('CLOSED', 'Print session closed'))
      session = new AbortController()
    }
    notify()
  }

  const unsubscribe = protocol.subscribeState(connectionChanged)

  async function open(): Promise<AbortSignal> {
    const signal = lifetime.signal
    signal.throwIfAborted()
    if (disposed) {
      throw new PrintClientError('CLOSED', 'Print client is disposed')
    }
    await protocol.connect()
    signal.throwIfAborted()
    if (protocol.state !== 'ready') {
      throw new PrintClientError('CLOSED', 'Print session closed')
    }
    if (
      protocol.extensionVersions[printClientContract.id] !==
      printClientContract.version
    ) {
      protocol.close()
      throw new ProtocolError(
        'PROTOCOL_MISMATCH',
        'Desktop print extension was not negotiated',
      )
    }
    return session.signal
  }

  function rpc<K extends keyof Methods>(
    method: K,
    params: MethodParams<Methods[K]>,
    requestOptions?: RequestOptions,
  ): Promise<MethodResult<Methods[K]>> {
    return protocol.request(method, params, requestOptions)
  }

  async function pairSession(
    signal: AbortSignal,
    code?: string,
  ): Promise<void> {
    signal.throwIfAborted()
    const result = await rpc(
      'pairing.pair',
      {
        account: options.account,
        ...(code === undefined ? {} : { code }),
      },
      { signal, timeoutMs: pairingTimeoutMs },
    )
    signal.throwIfAborted()
    await protocol.authenticate(result)
    signal.throwIfAborted()
    credentials.write(result.token)
    authorized = true
    notify()
    signal.throwIfAborted()
  }

  async function handleAuthorizationFailure(
    error: unknown,
    signal: AbortSignal,
  ) {
    if (
      !(error instanceof ProtocolError) ||
      error.code !== 'PAIRING_CODE_REQUIRED'
    ) {
      throw error
    }
    signal.throwIfAborted()
    const context = Object.freeze({ error: failure(error) })
    extensions.emit('authorization.required', context, () => !signal.aborted)
    signal.throwIfAborted()

    const pending = extensions.run('authorization.required', context, signal)
    if (!pending) {
      throw error
    }
    await waitForAuthorization(pending, signal, () => signal.reason)
    signal.throwIfAborted()
    if (!authorized) {
      throw error
    }
  }

  function startAuthorization(signal: AbortSignal): Promise<void> {
    // 显式 pair 只等待协议尝试，不等待允许调用 pair 的中间件。
    implicit = pairSession(signal).finally(() => {
      if (session.signal === signal) {
        implicit = undefined
      }
    })
    const pending = implicit
      .catch((error: unknown) => handleAuthorizationFailure(error, signal))
      .finally(() => {
        if (authorization === pending) {
          authorization = undefined
        }
      })
    authorization = pending
    return pending
  }

  async function authorize(): Promise<AbortSignal> {
    const signal = await open()
    signal.throwIfAborted()
    if (authorization) {
      // 显式配对只完成协议认证，不能跳过共享授权流程中的中间件。
      await authorization
    } else if (!authorized) {
      await (explicit?.pending ?? startAuthorization(signal))
    }
    signal.throwIfAborted()
    return signal
  }

  function assertActive(): void {
    if (disposed) {
      throw new PrintClientError('CLOSED', 'Print client is disposed')
    }
  }

  async function pair(code: string): Promise<void> {
    if (!isPairingCode(code)) {
      throw new PrintClientError(
        'PAIRING_INVALID',
        'Pairing code must be 6 digits',
      )
    }
    if (explicit) {
      if (explicit.code === code) {
        return explicit.pending
      }
      throw new PrintClientError(
        'PAIRING_IN_PROGRESS',
        'A different pairing code is already pending',
      )
    }
    const lifetimeSignal = lifetime.signal
    const pending = Promise.resolve()
      .then(async () => {
        lifetimeSignal.throwIfAborted()
        const signal = await open()
        if (implicit) {
          await implicit.catch(() => undefined)
        }
        signal.throwIfAborted()
        if (!authorized) {
          await pairSession(signal, code)
        }
      })
      .finally(() => {
        if (explicit?.pending === pending) {
          explicit = undefined
        }
      })
    explicit = { code, pending }
    return pending
  }

  function disconnect(): void {
    try {
      lifetime.abort(
        new PrintClientError('CLOSED', 'Print client disconnected'),
      )
      lifetime = new AbortController()
      explicit = undefined
      protocol.close()
    } catch (error) {
      throw failure(error)
    }
  }

  return {
    async connect(): Promise<void> {
      try {
        await authorize()
      } catch (error) {
        throw failure(error)
      }
    },
    disconnect,
    dispose() {
      try {
        disposed = true
        disposal.abort()
        disconnect()
        unsubscribe()
        extensions.clear()
      } catch (error) {
        throw failure(error)
      }
    },
    /** 查询公开信息，不读取凭据或触发授权流程。 */
    async getDesktopInfo<K extends DesktopInfoKey>(
      keys: readonly K[],
      probeOptions: PrintClientTestOptions = {},
    ): Promise<Partial<Pick<DesktopInfo, K>>> {
      try {
        assertActive()
        return await readDesktopInfo(
          options,
          disposal.signal,
          probeOptions,
          keys,
        )
      } catch (error) {
        throw failure(error)
      }
    },
    on<K extends keyof PrintClientEvents>(
      event: K,
      listener: (payload: PrintClientEvents[K]) => void,
    ): () => void {
      try {
        assertActive()
        return extensions.on(event, listener)
      } catch (error) {
        throw failure(error)
      }
    },
    /** 批量请求绑定认证时的连接代际；断线后不重连或重放这些请求。 */
    async openSession<K extends keyof Methods>(
      signal?: AbortSignal,
    ): Promise<{
      request<M extends K>(
        method: M,
        params: MethodParams<Methods[M]>,
        options?: RequestOptions,
      ): Promise<MethodResult<Methods[M]>>
    }> {
      if (signal?.aborted) {
        throw new ProtocolError('REQUEST_CANCELLED')
      }
      const connection = await waitForAuthorization(authorize(), signal)
      connection.throwIfAborted()
      return {
        request(method, params, options) {
          return rpc(method, params, {
            ...options,
            signal: options?.signal
              ? AbortSignal.any([connection, options.signal])
              : connection,
          })
        },
      }
    },
    async pair(code: string): Promise<void> {
      try {
        await pair(code)
      } catch (error) {
        throw failure(error)
      }
    },
    async request<K extends keyof typeof printClientContract.methods>(
      method: K,
      params: MethodParams<Methods[K]>,
      requestOptions?: RequestOptions,
    ): Promise<MethodResult<Methods[K]>> {
      try {
        if (requestOptions?.signal?.aborted) {
          throw new ProtocolError('REQUEST_CANCELLED')
        }
        const signal = await waitForAuthorization(
          authorize(),
          requestOptions?.signal,
        )
        signal.throwIfAborted()
        return await rpc(method, params, requestOptions)
      } catch (error) {
        throw failure(error)
      }
    },
    get signal() {
      return lifetime.signal
    },
    get state() {
      return state()
    },
    async test(testOptions: PrintClientTestOptions = {}): Promise<void> {
      try {
        assertActive()
        await testPrintConnection(options, disposal.signal, testOptions)
      } catch (error) {
        throw failure(error)
      }
    },
    use<K extends keyof PrintClientMiddlewareStages>(
      stage: K,
      middleware: (
        context: PrintClientMiddlewareStages[K],
      ) => Promise<void> | void,
    ): () => void {
      try {
        assertActive()
        return extensions.use(stage, middleware)
      } catch (error) {
        throw failure(error)
      }
    },
  }
}

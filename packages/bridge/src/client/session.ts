import type { Client, ClientState } from '@printstack/protocol'

import { createWebSocketOpener, ProtocolError } from '@printstack/protocol'

import type { printClientContract } from '../contracts'
import type { MethodResult } from '../contracts/method'
import type { BusinessMethod, Methods, Outgoing } from './desktop-contract'
import type {
  PrintClientEvents,
  PrintClientOptions,
  PrintClientState,
} from './types'

import { isPairingCode } from '../contracts/pairing'
import { checkCancellation, waitForOperation } from './cancellation'
import { createCredentialStore } from './credentials'
import {
  desktopCapabilities,
  desktopExtensions,
  supportsDesktopSession,
} from './desktop-contract'
import { failure, PrintClientError } from './error'
import { createClientEvents } from './events'
import { createProtocolClient, wrapOpener } from './protocol-client'

type RequestOptions = NonNullable<Parameters<Client['request']>[2]>
const pairingTimeoutMs = 120_000

export function createPrintSession(
  options: PrintClientOptions & { account: string; url: string },
) {
  const credentials = createCredentialStore(options)
  const events = createClientEvents()
  let authorized = false
  let disposed = false
  let lifetime = new AbortController()
  const disposal = new AbortController()
  let session = new AbortController()
  let pairing: undefined | { code?: string; pending: Promise<void> }
  let announced: PrintClientState = 'disconnected'
  const protocol = createProtocolClient({
    autoReconnect: true,
    extensions: desktopExtensions,
    maxSendBufferBytes: options.maxSendBufferBytes,
    open: wrapOpener(options.open ?? createWebSocketOpener(options.url)),
    async prepareSession({ authenticate, signal, supportedMembers }) {
      authorized = false
      if (!supportsDesktopSession(supportedMembers.methods)) {
        throw new ProtocolError(
          'PROTOCOL_MISMATCH',
          'No supported desktop business method was negotiated',
          undefined,
          false,
        )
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
        credentials.clear(token)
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
    events.emit('state.changed', next, () => state() === next)
  }

  function connectionChanged(next: ClientState): void {
    if (next !== 'ready') {
      authorized = false
      session.abort(new PrintClientError('CLOSED', 'Print session closed'))
      session = new AbortController()
    }
    notify()
  }

  const unsubscribe = protocol.subscribeState(connectionChanged)

  async function open(immediate = false): Promise<AbortSignal> {
    const signal = lifetime.signal
    signal.throwIfAborted()
    if (disposed) {
      throw new PrintClientError('CLOSED', 'Print client is disposed')
    }
    await protocol.connect({ respectBackoff: !immediate })
    signal.throwIfAborted()
    if (protocol.state !== 'ready') {
      throw new PrintClientError('CLOSED', 'Print session closed')
    }
    return session.signal
  }

  function rpc<K extends keyof Methods>(
    method: K,
    params: Outgoing<K>,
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

  async function requireAuthorization(): Promise<AbortSignal> {
    const signal = await open()
    signal.throwIfAborted()
    if (!authorized) {
      throw new ProtocolError('AUTHENTICATION_REQUIRED')
    }
    return signal
  }

  function assertActive(): void {
    if (disposed) {
      throw new PrintClientError('CLOSED', 'Print client is disposed')
    }
  }

  async function pair(code?: string): Promise<void> {
    if (code !== undefined && !isPairingCode(code)) {
      throw new PrintClientError(
        'PAIRING_INVALID',
        'Pairing code must be 6 digits',
      )
    }
    if (pairing) {
      if (pairing.code === code) {
        return pairing.pending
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
        signal.throwIfAborted()
        if (!authorized) {
          await pairSession(signal, code)
        }
      })
      .finally(() => {
        if (pairing?.pending === pending) {
          pairing = undefined
        }
      })
    pairing = { code, pending }
    return pending
  }

  function disconnect(): void {
    try {
      lifetime.abort(
        new PrintClientError('CLOSED', 'Print client disconnected'),
      )
      lifetime = new AbortController()
      pairing = undefined
      protocol.close()
    } catch (error) {
      throw failure(error)
    }
  }

  /** 批量请求绑定认证时的连接代际；断线后不重连或重放这些请求。 */
  async function openSession<K extends BusinessMethod>(
    signal?: AbortSignal,
  ): Promise<{
    request<M extends K>(
      method: M,
      params: Outgoing<M>,
      options?: RequestOptions,
    ): Promise<MethodResult<Methods[M]>>
  }> {
    checkCancellation(signal)
    const connection = await waitForOperation(requireAuthorization(), signal)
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
  }

  return {
    get capabilities() {
      const methods =
        protocol.state === 'ready' ? protocol.supportedMembers.methods : []
      return desktopCapabilities(methods)
    },
    /** 建立正式连接，仅尝试已有凭据，不发起配对。 */
    async connect(): Promise<'authorization-required' | 'ready'> {
      try {
        const signal = await open(true)
        signal.throwIfAborted()
        return authorized ? 'ready' : 'authorization-required'
      } catch (error) {
        throw failure(error)
      }
    },
    /** 借用调用时已就绪的请求接口；不建连，不交出关闭权限。 */
    currentConnection(): Pick<Client, 'request'> | undefined {
      return protocol.state === 'ready' ? protocol : undefined
    },
    disconnect,
    disposalSignal: disposal.signal,
    dispose() {
      try {
        disposed = true
        disposal.abort(
          new PrintClientError('CLOSED', 'Print client is disposed'),
        )
        disconnect()
        unsubscribe()
        events.clear()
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
        return events.on(event, listener)
      } catch (error) {
        throw failure(error)
      }
    },
    openSession,
    /** 仅在显式请求时发起桌面授权，可附带六位配对码。 */
    async pair(code?: string): Promise<void> {
      try {
        await pair(code)
      } catch (error) {
        throw failure(error)
      }
    },
    async request<K extends keyof typeof printClientContract.methods>(
      method: K,
      params: Outgoing<K>,
      requestOptions?: RequestOptions,
    ): Promise<MethodResult<Methods[K]>> {
      try {
        const connection = await openSession<K>(requestOptions?.signal)
        return await connection.request(method, params, requestOptions)
      } catch (error) {
        throw failure(error)
      }
    },
    get signal() {
      return disposed ? disposal.signal : lifetime.signal
    },
    get state() {
      return state()
    },
  }
}

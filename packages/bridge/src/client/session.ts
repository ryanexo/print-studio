import type { ClientState } from '@printstack/protocol'

import {
  Client,
  createWebSocketOpener,
  ProtocolError,
} from '@printstack/protocol'

import type { MethodParams, MethodResult } from '../contracts/method'
import type { PrintClientOptions, PrintClientState } from './types'

import { pairingContract, printClientContract } from '../contracts'
import { isPairingCode } from '../contracts/pairing'
import { createCredentialStore } from './credentials'
import { failure, PrintClientError } from './error'

type Methods = typeof pairingContract.methods &
  typeof printClientContract.methods
type RequestOptions = NonNullable<Parameters<Client['request']>[2]>
const pairingTimeoutMs = 120_000

/** 等待共享授权，单个请求取消时保留授权流程供其他调用使用。 */
function waitForAuthorization<T>(
  pending: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) {
    return pending
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(new ProtocolError('REQUEST_CANCELLED'))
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
  const listeners = new Set<(state: PrintClientState) => void>()
  let authorized = false
  let disposed = false
  let lifetime = new AbortController()
  let session = new AbortController()
  let implicit: Promise<void> | undefined
  let explicit: undefined | { code: string; pending: Promise<void> }
  let announced: PrintClientState = 'disconnected'
  const protocol = new Client({
    autoReconnect: true,
    extensions: [printClientContract, pairingContract],
    maxSendBufferBytes: options.maxSendBufferBytes,
    open: options.open ?? createWebSocketOpener(options.url),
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
    for (const listener of Array.from(listeners)) {
      if (state() !== next) {
        break
      }
      if (!listeners.has(listener)) {
        continue
      }
      try {
        listener(next)
      } catch (error) {
        console.error(error)
      }
    }
  }

  function connectionChanged(next: ClientState): void {
    if (next !== 'ready') {
      authorized = false
      implicit = undefined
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

  async function authorize(): Promise<AbortSignal> {
    const signal = await open()
    signal.throwIfAborted()
    if (authorized) {
      return signal
    }
    if (explicit) {
      await explicit.pending
    } else {
      implicit ??= pairSession(signal).finally(() => {
        if (session.signal === signal) {
          implicit = undefined
        }
      })
      await implicit
    }
    signal.throwIfAborted()
    return signal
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
    lifetime.abort(new PrintClientError('CLOSED', 'Print client disconnected'))
    lifetime = new AbortController()
    explicit = undefined
    protocol.close()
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
      disposed = true
      disconnect()
      unsubscribe()
      listeners.clear()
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
    subscribe(listener: (state: PrintClientState) => void): () => void {
      if (disposed) {
        throw new PrintClientError('CLOSED', 'Print client is disposed')
      }
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

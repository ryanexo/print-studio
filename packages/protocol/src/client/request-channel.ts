import type { ResponseFrame } from '../protocol/envelope'
import type { Timers } from '../runtime/timers'

import { cancelRequestFrame } from '../protocol/envelope'
import { ProtocolError } from '../protocol/errors'
import { MAX_IN_FLIGHT_REQUESTS } from '../protocol/limits'
import { InFlightRegistry } from '../runtime/in-flight'
import { CancelableTimer } from '../runtime/timers'
import { exceedsByteLimit } from '../transport/utf8'
import { ClientError } from './errors'
import { SendWindow } from './send-window'

type RequestOutcome =
  { error: unknown; kind: 'failure' } | { kind: 'success'; value: unknown }
type SettleRequest = (outcome: RequestOutcome, notifyPeer?: boolean) => void

/** 单连接请求通道，负责发送窗口、关联 ID 和未决请求结算。 */
export class RequestChannel {
  private closed = false
  private readonly pending = new InFlightRegistry<SettleRequest>(
    MAX_IN_FLIGHT_REQUESTS,
  )
  private requestSequence = 0
  private readonly window: SendWindow

  constructor(
    private readonly sendText: (text: string) => void,
    private readonly config: {
      capacity: number
      queueTimeoutMs: number
      requestTimeoutMs: number
      timers: Timers
    },
  ) {
    this.window = new SendWindow({
      capacity: config.capacity,
      max: 1,
      timeoutMs: config.queueTimeoutMs,
      timers: config.timers,
    })
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.window.dispose()
    const error = new ClientError('CLOSED', 'Connection closed')
    this.pending.clear((_id, settle) => settle({ error, kind: 'failure' }))
  }

  configure(maxInFlight: number): void {
    this.window.setMax(maxInFlight)
  }

  receive(frame: ResponseFrame): void {
    const settle = this.pending.remove(frame.id)
    if (!settle) return
    if (frame.ok) settle({ kind: 'success', value: frame.result })
    else {
      const { code, message, retryable, retryAfterMs } = frame.error
      settle({
        error: new ProtocolError(code, message, retryAfterMs, retryable),
        kind: 'failure',
      })
    }
  }

  async send(
    method: string,
    params: unknown,
    maxMessageBytes: number,
    {
      signal,
      timeoutMs = this.config.requestTimeoutMs,
    }: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<unknown> {
    this.assertOpen(signal)
    const id = `c-${++this.requestSequence}`
    const text = JSON.stringify({ id, method, params })
    if (exceedsByteLimit(text, maxMessageBytes))
      throw new ClientError(
        'MESSAGE_TOO_LARGE',
        'Request exceeds message limit',
      )
    await this.window.acquire(signal)
    try {
      this.assertOpen(signal)
    } catch (error) {
      this.window.release()
      throw error
    }
    return this.sendTrackedRequest(id, text, signal, timeoutMs)
  }

  private assertOpen(signal?: AbortSignal): void {
    if (signal?.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    if (this.closed) throw new ClientError('CLOSED', 'Connection closed')
  }

  private sendTrackedRequest(
    id: string,
    text: string,
    signal: AbortSignal | undefined,
    timeoutMs: number,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const fail = (error: unknown, notifyPeer = false) =>
        this.pending.remove(id)?.({ error, kind: 'failure' }, notifyPeer)
      const abort = () => fail(new ProtocolError('REQUEST_CANCELLED'), true)
      const timer = new CancelableTimer(this.config.timers, timeoutMs, () =>
        fail(new ClientError('REQUEST_TIMEOUT', 'Request timed out'), true),
      )
      const settle: SettleRequest = (outcome, notifyPeer) => {
        timer.cancel()
        signal?.removeEventListener('abort', abort)
        this.window.release()
        if (outcome.kind === 'success') resolve(outcome.value)
        else reject(outcome.error)
        if (notifyPeer) {
          try {
            this.sendText(JSON.stringify(cancelRequestFrame(id)))
          } catch {
            return
          }
        }
      }
      if (!this.pending.add(id, settle)) {
        settle({
          error: new ClientError(
            'CLIENT_OVERLOADED',
            'In-flight registry is full',
          ),
          kind: 'failure',
        })
        return
      }
      signal?.addEventListener('abort', abort, { once: true })
      try {
        this.sendText(text)
      } catch (error) {
        fail(error)
      }
    })
  }
}

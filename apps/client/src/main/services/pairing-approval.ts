import { randomUUID } from 'node:crypto'

import type { PairingApproval } from '../../shared/contracts'

interface PendingApproval {
  abort: () => void
  request: PairingApproval
  resolve: (approved: boolean) => void
  signal: AbortSignal
}

/** 按顺序处理网页连接确认，并在窗口关闭时拒绝待处理请求。 */
export function createPairingApproval(options: {
  activate: () => void
  publish: (request: null | PairingApproval) => void
}) {
  const pending: PendingApproval[] = []

  function current(): null | PairingApproval {
    return pending[0]?.request ?? null
  }

  function publishCurrent(): void {
    const request = current()
    options.publish(request)
    if (request) {
      options.activate()
    }
  }

  function finish(entry: PendingApproval, approved: boolean): void {
    const index = pending.indexOf(entry)
    if (index < 0) {
      return
    }
    pending.splice(index, 1)
    entry.signal.removeEventListener('abort', entry.abort)
    entry.resolve(approved)
    if (index === 0) {
      publishCurrent()
    }
  }

  return {
    approve(
      request: { account: string; origin: string },
      signal: AbortSignal,
    ): Promise<boolean> {
      if (signal.aborted) {
        return Promise.resolve(false)
      }
      return new Promise((resolve) => {
        const entry: PendingApproval = {
          abort: () => finish(entry, false),
          request: { ...request, id: randomUUID() },
          resolve,
          signal,
        }
        signal.addEventListener('abort', entry.abort, { once: true })
        pending.push(entry)
        if (pending.length === 1) {
          publishCurrent()
        }
      })
    },
    cancelAll(): void {
      for (const entry of pending.splice(0)) {
        entry.signal.removeEventListener('abort', entry.abort)
        entry.resolve(false)
      }
      options.publish(null)
    },
    complete(id: string, approved: boolean): boolean {
      const entry = pending[0]
      if (!entry || entry.request.id !== id) {
        return false
      }
      finish(entry, approved)
      return true
    },
    current,
  }
}

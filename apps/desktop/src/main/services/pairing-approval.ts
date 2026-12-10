import { v7 as uuidv7 } from 'uuid'

import type {
  PairingApproval,
  PairingApprovalOutcome,
} from '../../shared/contracts'

interface PendingApproval {
  abort: () => void
  request: PairingApproval
  resolve: (outcome: PairingApprovalOutcome) => void
  signal: AbortSignal
}

/** 按顺序处理网页连接确认，并在窗口关闭时取消待处理请求。 */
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

  function finish(
    entry: PendingApproval,
    outcome: PairingApprovalOutcome,
  ): void {
    const index = pending.indexOf(entry)
    if (index < 0) {
      return
    }
    pending.splice(index, 1)
    entry.signal.removeEventListener('abort', entry.abort)
    entry.resolve(outcome)
    if (index === 0) {
      publishCurrent()
    }
  }

  return {
    approve(
      request: { account: string; origin: string },
      signal: AbortSignal,
    ): Promise<PairingApprovalOutcome> {
      if (signal.aborted) {
        return Promise.resolve('cancelled')
      }
      return new Promise((resolve) => {
        const entry: PendingApproval = {
          abort: () => finish(entry, 'cancelled'),
          request: { ...request, id: uuidv7() },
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
    /** 关闭工作区时单独标记原因；服务释放时保留普通取消。 */
    cancelAll(outcome: 'cancelled' | 'workspace-closed' = 'cancelled'): void {
      for (const entry of pending.splice(0)) {
        entry.signal.removeEventListener('abort', entry.abort)
        entry.resolve(outcome)
      }
      options.publish(null)
    },
    complete(id: string, approved: boolean): boolean {
      const entry = pending[0]
      if (!entry || entry.request.id !== id) {
        return false
      }
      finish(entry, approved ? 'approved' : 'denied')
      return true
    },
    current,
  }
}

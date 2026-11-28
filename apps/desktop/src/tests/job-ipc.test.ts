import { describe, expect, it, vi } from 'vitest'

import type { ElectronPreparedPrint } from '../main/infrastructure/executor/electron-executor'
import type { DesktopIpcScope } from '../main/interaction/ipc-manager'
import type { PrintRequest } from '../shared/contracts'
import type { DesktopIpcRequests } from '../shared/ipc'

import { createJobQueue } from '../main/core/queue'
import { registerPrintingIpc } from '../main/interaction/ipc/printing'
import { createTestJobStore } from './support/job-store'

type Handler = (value: unknown) => unknown

const printer = {
  description: '',
  displayName: 'Printer',
  isDefault: true,
  name: 'printer',
}

function request(idempotencyKey = 'order-1'): PrintRequest {
  return {
    copies: 1,
    document: { pages: [{ height: 297, width: 210 }] },
    idempotencyKey,
    input: { order: 1 },
    options: { mode: 'silent' },
    printerName: 'printer',
  }
}

/** 以真实队列和存储注册打印 IPC，返回通道处理函数。 */
function setup() {
  const store = createTestJobStore()
  const executor = {
    listPrinters: vi.fn(async () => [printer]),
    prepare: vi.fn(async (): Promise<ElectronPreparedPrint> => {
      return {
        content: '',
        pages: 1,
        sheet: { height: 297, width: 210 },
        warnings: [],
      }
    }),
    preview: async () => {},
    submit: vi.fn(async () => {}),
  }
  const queue = createJobQueue(store, executor)
  const handlers = new Map<string, Handler>()
  const scope = {
    handle(channel: keyof DesktopIpcRequests, action: Handler) {
      handlers.set(channel, action)
    },
  } as DesktopIpcScope
  registerPrintingIpc(scope, {
    executor,
    printerSelection: { complete: vi.fn(), current: vi.fn(() => null) },
    queue,
  })
  function invoke<Channel extends keyof DesktopIpcRequests>(
    channel: Channel,
    value?: DesktopIpcRequests[Channel]['input'] | unknown,
  ) {
    const handler = handlers.get(channel)
    if (!handler) {
      throw new Error(`Missing handler: ${channel}`)
    }
    return handler(value) as DesktopIpcRequests[Channel]['output']
  }
  return { executor, invoke, queue, store }
}

describe('job IPC', () => {
  it('returns task details with attempts and events', async () => {
    const { invoke, queue } = setup()
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    const detail = invoke('jobs:detail', job.id)
    expect(detail?.job).toMatchObject({ id: job.id, status: 'submitted' })
    expect(detail?.attempts).toHaveLength(1)
    expect(detail?.events.map((event) => event.eventType)).toEqual([
      'queued',
      'rendering',
      'submitting',
      'submitted',
    ])
    expect(invoke('jobs:detail', 'missing')).toBeNull()
    await queue.stop()
  })

  it.each([undefined, '', 7, 'x'.repeat(129)])(
    'rejects the job id %j',
    async (id) => {
      const { invoke, queue } = setup()
      expect(() => invoke('jobs:detail', id)).toThrow('Invalid job id')
      expect(() => invoke('jobs:remove', id)).toThrow('Invalid job id')
      expect(() => invoke('jobs:action', { action: 'cancel', id })).toThrow(
        'Invalid job id',
      )
      await queue.stop()
    },
  )

  it('reprints from the stored snapshot with validated overrides', async () => {
    const { executor, invoke, queue } = setup()
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    expect(invoke('jobs:reprint', { action: 'retry', id: job.id })).toBeNull()
    const reprinted = invoke('jobs:reprint', {
      action: 'reprint',
      id: job.id,
      overrides: { copies: 3 },
    })
    if (!reprinted) {
      throw new Error('Reprint was not accepted')
    }
    await vi.waitFor(() =>
      expect(queue.get('desktop', reprinted.id)?.status).toBe('submitted'),
    )
    expect(executor.prepare).toHaveBeenLastCalledWith(
      expect.objectContaining({ copies: 3, input: { order: 1 } }),
    )
    expect(
      queue.listDesktop().find((entry) => entry.id === reprinted.id),
    ).toMatchObject({ copies: 3, previousJobId: job.id })
    await queue.stop()
  })

  it.each([
    [{ action: 'cancel', id: 'job' }, 'Invalid reprint action'],
    [
      { action: 'reprint', id: 'job', overrides: null },
      'Invalid print overrides',
    ],
    [
      { action: 'reprint', id: 'job', overrides: { copies: 0 } },
      'Invalid copies',
    ],
    [
      { action: 'retry', id: 'job', overrides: { printerName: ' ' } },
      'Invalid printer name',
    ],
  ])('rejects the reprint request %j', async (value, message) => {
    const { invoke, queue } = setup()
    expect(() => invoke('jobs:reprint', value)).toThrow(message)
    await queue.stop()
  })

  it('no longer accepts resubmission through jobs:action', async () => {
    const { invoke, queue } = setup()
    expect(() =>
      invoke('jobs:action', { action: 'reprint', id: 'job' }),
    ).toThrow('Invalid job action')
    await queue.stop()
  })

  it('validates and forwards statistics queries', async () => {
    const { invoke, queue } = setup()
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    expect(
      invoke('jobs:statistics', { groupBy: 'status', unexpected: true }),
    ).toMatchObject({
      groups: [expect.objectContaining({ key: 'submitted', total: 1 })],
      total: 1,
    })
    expect(invoke('jobs:statistics', undefined)).toMatchObject({ total: 1 })
    expect(() => invoke('jobs:statistics', { groupBy: 'year' })).toThrow(
      'Invalid statistics group',
    )
    expect(() =>
      invoke('jobs:statistics', { endTime: 1, startTime: 2 }),
    ).toThrow('Invalid statistics time range')
    expect(() => invoke('jobs:statistics', { startTime: -1 })).toThrow(
      'Invalid statistics time range',
    )
    await queue.stop()
  })
})

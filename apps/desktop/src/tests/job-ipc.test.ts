import { describe, expect, it, vi } from 'vitest'

import type { PrintExecutor } from '../main/core/queue'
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
  const executor: PrintExecutor<ElectronPreparedPrint> = {
    listPrinters: vi.fn(async () => [printer]),
    prepare: vi.fn(async (): Promise<ElectronPreparedPrint> => {
      return {
        content: '',
        format: 'pdf',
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
    data: { clearHistory: vi.fn() },
    printerSelection: { complete: vi.fn(), current: vi.fn(() => null) },
    printerSettings: {
      current: vi.fn(),
      listPrinters: executor.listPrinters,
      resolveDefault: vi.fn(),
      set: vi.fn(),
    },
    printPreview: { open: vi.fn(async () => null) },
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

  it('edits waiting jobs through jobs:edit', async () => {
    const { invoke, queue } = setup()
    // 预览模式且预览永不结束，让后续任务保持排队。
    const waiting = request('blocker')
    delete waiting.options
    const blocker = queue.submit('desktop', waiting)
    const target = queue.submit('desktop', request('target'))
    expect(
      invoke('jobs:edit', {
        id: target.id,
        update: { copies: 3, expectedSequence: target.sequence },
      }),
    ).toBe(true)
    expect(
      invoke('jobs:edit', {
        id: target.id,
        update: { copies: 4, expectedSequence: target.sequence },
      }),
    ).toBe(false)
    expect(() =>
      invoke('jobs:edit', { id: target.id, update: { expectedSequence: -1 } }),
    ).toThrow('Invalid job sequence')
    expect(
      queue.listDesktop().find((entry) => entry.id === target.id),
    ).toMatchObject({ copies: 3 })
    expect(() =>
      invoke('jobs:edit', { id: target.id, update: { copies: 0 } }),
    ).toThrow('Invalid copies')
    expect(() =>
      invoke('jobs:edit', { id: target.id, update: { printerName: ' ' } }),
    ).toThrow('Invalid printer name')
    expect(() =>
      invoke('jobs:edit', { id: target.id, update: { options: 'x' } }),
    ).toThrow('Invalid print options')
    expect(() => invoke('jobs:edit', { id: target.id, update: null })).toThrow(
      'Invalid print overrides',
    )
    expect(invoke('jobs:edit', { id: blocker.id, update: {} })).toBe(false)
    await queue.stop()
  })

  it('reorders waiting jobs through jobs:reorder', async () => {
    const { invoke, queue } = setup()
    const waiting = request('blocker')
    delete waiting.options
    queue.submit('desktop', waiting)
    const target = queue.submit('desktop', request('target'))
    expect(invoke('jobs:reorder', { id: target.id, target: 'top' })).toBe(true)
    expect(
      queue.listDesktop().find((entry) => entry.id === target.id),
    ).toMatchObject({ queuePosition: 1 })
    expect(() =>
      invoke('jobs:reorder', { id: target.id, target: 'bottom' }),
    ).toThrow('Invalid reorder target')
    expect(invoke('jobs:reorder', { id: 'missing', target: 'top' })).toBe(false)
    await queue.stop()
  })

  it('returns attempt artifacts as base64 through jobs:artifact', async () => {
    const { executor, invoke, queue, store } = setup()
    executor.toArtifact = () => Buffer.from('%PDF-test')
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    const attempt = store.listAttempts(job.id)[0]
    expect(
      invoke('jobs:artifact', { attemptId: attempt?.id ?? '', id: job.id }),
    ).toBe(Buffer.from('%PDF-test').toString('base64'))
    expect(
      invoke('jobs:artifact', { attemptId: 'missing', id: job.id }),
    ).toBeNull()
    expect(() =>
      invoke('jobs:artifact', { attemptId: '', id: job.id }),
    ).toThrow('Invalid job id')
    await queue.stop()
  })
})

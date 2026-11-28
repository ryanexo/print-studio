import { DEFAULT_PRINT_LIMITS } from '@printstack/print-client/contracts'
import { describe, expect, it, vi } from 'vitest'

import type { PreparedPrint } from '../main/core/queue'
import type { PrintJob, PrintRequest } from '../shared/contracts'

import { PrintPageSelectionError } from '../main/core/queue'
import { createWorkspacePrintPreview } from '../main/services/workspace-print-preview'

const request: PrintRequest = {
  copies: 2,
  document: { pages: [{ height: 60, width: 90 }] },
  idempotencyKey: 'draft',
  input: {},
  printerName: 'office',
}

const job: PrintJob = {
  createdAt: 10,
  id: 'job',
  printerName: 'office',
  sequence: 1,
  source: 'desktop',
  status: 'queued',
  updatedAt: 10,
  warnings: [],
}

/** 构建可核对是否实际入队的预览服务。 */
function fixture() {
  const prepared = { content: 'PDF', pages: 1, warnings: [] }
  const prepare = vi.fn(async () => prepared)
  const submit = vi.fn(
    (_request: PrintRequest, _prepared: PreparedPrint) => job,
  )
  const preview = createWorkspacePrintPreview({
    limits: () => DEFAULT_PRINT_LIMITS,
    prepare,
    submit,
  })
  return { prepare, prepared, preview, submit }
}

describe('workspace print preview', () => {
  it('queues the exact reviewed output once, never while preparing it', async () => {
    const { prepared, preview, submit } = fixture()
    const result = await preview.prepare(request)
    expect(result).toMatchObject({
      preview: { copies: 2, pdf: 'PDF', printerName: 'office' },
    })
    expect(submit).not.toHaveBeenCalled()
    expect(() => preview.submit('invalid')).toThrow()
    if (!('id' in result)) {
      throw new Error('Preview failed')
    }
    expect(preview.submit(result.id)).toEqual(job)
    expect(preview.submit(result.id)).toEqual(job)
    expect(submit).toHaveBeenCalledOnce()
    expect(submit.mock.calls[0]).toEqual([request, prepared])
    expect(submit.mock.calls[0]?.[1]).toBe(prepared)
  })

  it('rejects invalid, silent or oversized requests before rendering and reports actual page errors', async () => {
    const { prepare, preview } = fixture()
    await expect(preview.prepare({ ...request, copies: 0 })).rejects.toThrow()
    await expect(
      preview.prepare({ ...request, options: { mode: 'silent' } }),
    ).rejects.toThrow()
    await expect(
      preview.prepare({
        ...request,
        input: { text: 'x'.repeat(DEFAULT_PRINT_LIMITS.maxJobBytes) },
      }),
    ).rejects.toThrow()
    expect(prepare).not.toHaveBeenCalled()
    prepare.mockRejectedValueOnce(new PrintPageSelectionError())
    await expect(preview.prepare(request)).resolves.toEqual({ error: 'pages' })
  })

  it('discards old previews without invalidating a new one or leaking an enqueue side effect', async () => {
    const { preview, submit } = fixture()
    const pending = preview.prepare(request)
    await expect(preview.prepare(request)).resolves.toEqual({ error: 'busy' })
    const first = await pending
    const second = await preview.prepare(request)
    if (!('id' in first) || !('id' in second)) {
      throw new Error('Preview failed')
    }
    preview.discard(first.id)
    expect(() => preview.submit(first.id)).toThrow()
    expect(submit).not.toHaveBeenCalled()
    expect(preview.submit(second.id)).toEqual(job)
    preview.discard(second.id)
    expect(() => preview.submit(second.id)).toThrow()
  })
})

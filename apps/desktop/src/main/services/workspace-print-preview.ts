import type { PrintLimits } from '@printstack/print-client/contracts'

import { parsePrintRequest } from '@printstack/print-client/contracts'
import { randomUUID } from 'node:crypto'

import type {
  PreparedPrintPreview,
  PrintJob,
  PrintRequest,
} from '@/shared/contracts'

import type { PreparedPrint } from '../core/queue'

import { PrintPageSelectionError } from '../core/queue'

/** 保留一份待审阅版面；只接受工作区以确认标识提交，不接受回传的 PDF。 */
export function createWorkspacePrintPreview<
  Prepared extends PreparedPrint,
>(options: {
  limits(): PrintLimits
  prepare(request: PrintRequest): Promise<Prepared>
  submit(request: PrintRequest, prepared: Prepared): PrintJob
}) {
  let preparing = false
  let pending:
    undefined | { id: string; prepared: Prepared; request: PrintRequest }
  let receipt: undefined | { id: string; job: PrintJob }

  /** 生成待审阅产物，不写入打印队列。 */
  async function prepare(value: unknown): Promise<PreparedPrintPreview> {
    if (preparing) {
      return { error: 'busy' }
    }
    const limits = options.limits()
    const request = parsePrintRequest(value, limits)
    if (Buffer.byteLength(JSON.stringify(request)) > limits.maxJobBytes) {
      throw new Error('Print request is too large')
    }
    if (request.options?.mode === 'silent') {
      throw new Error('Silent print does not require a preview')
    }
    preparing = true
    pending = undefined
    receipt = undefined
    try {
      const prepared = await options.prepare(request)
      const id = randomUUID()
      pending = { id, prepared, request }
      return {
        id,
        preview: {
          copies: request.copies,
          pdf: prepared.content,
          printerName: request.printerName,
          settings: request.options,
        },
        warnings: prepared.warnings,
      }
    } catch (error) {
      if (error instanceof PrintPageSelectionError) {
        return { error: 'pages' }
      }
      console.error('Workspace print preview failed', error)
      return { error: 'render' }
    } finally {
      preparing = false
    }
  }

  /** 释放已返回的预览；迟到的释放不影响更新后的产物。 */
  function discard(id: unknown): void {
    if (pending && pending.id === id) {
      pending = undefined
    }
    if (receipt && receipt.id === id) {
      receipt = undefined
    }
  }

  /** 确认后将原请求与同一 PDF 入队；重复确认返回同一任务。 */
  function submit(id: unknown): PrintJob {
    if (receipt && receipt.id === id) {
      return receipt.job
    }
    if (!pending || pending.id !== id) {
      throw new Error('Print preview is no longer available')
    }
    const job = options.submit(pending.request, pending.prepared)
    receipt = { id: pending.id, job }
    pending = undefined
    return job
  }

  return { discard, prepare, submit }
}

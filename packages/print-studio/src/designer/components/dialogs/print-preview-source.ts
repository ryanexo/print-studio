import type { PrintDocument } from '../../../core/types'
import type { RenderExecutionOptions } from '../../../parser'

/** 独立预览使用的文档和打印数据快照。 */
export interface PrintPreviewSnapshot {
  document: PrintDocument
  input: Record<string, unknown>
}

/** 打印预览所需的状态与操作。 */
export interface PrintPreviewSource {
  capture(error: unknown): unknown
  close(): void
  getSampleInput?(): Record<string, unknown>
  readonly imageLoadTimeoutMs?: number
  readonly name: string
  print?(target: Window): void
  render(
    input: Record<string, unknown>,
    execution: RenderExecutionOptions & { signal: AbortSignal },
  ): Promise<{ html: string; warnings: string[] }>
  readonly request: undefined | { previewInput?: Record<string, unknown> }
  readonly revision: number
  readonly showPrintData?: boolean
}

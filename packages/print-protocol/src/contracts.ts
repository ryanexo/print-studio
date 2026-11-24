/** 系统打印队列的基本信息。 */
export interface PrinterInfo {
  description: string
  displayName: string
  name: string
}

export const jobStatuses = [
  'failed',
  'queued',
  'rendering',
  'submitted',
  'submitting',
  'unknown',
] as const

/** 打印任务的可观察阶段。 */
export type JobStatus = (typeof jobStatuses)[number]

/** 提交到客户端的模板和打印选项。 */
export interface PrintRequest {
  copies: number
  document: unknown
  idempotencyKey: string
  input: Record<string, unknown>
  printerName: string
}

/** 不包含打印内容的任务快照。 */
export interface PrintJob {
  createdAt: number
  error?: string
  id: string
  printerName: string
  sequence: number
  source: string
  status: JobStatus
  updatedAt: number
  warnings: string[]
}

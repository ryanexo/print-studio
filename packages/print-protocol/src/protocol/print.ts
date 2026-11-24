import type { PrintLimits } from './limits.js'

import { array, integer, invalid, isRecord, record, text } from './decode.js'

/** 系统打印队列的基本信息。 */
export interface PrinterInfo {
  /** 系统提供的打印队列描述，可能为空。 */
  description: string
  /** 供界面展示的名称。 */
  displayName: string
  /** 是否为识别出的系统默认打印机；无法读取默认项时为 `false`。 */
  isDefault: boolean
  /** 系统队列名称，提交时用作 `printerName`。 */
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

/**
 * 打印队列可观察的任务阶段。`queued` 等待处理，`rendering` 正在渲染，`submitting` 正在提交给系统。
 * `submitted` 表示系统已接收，并不证明实际出纸。`failed` 表示处理失败，`unknown` 表示提交结果无法确认。
 */
export type JobStatus = (typeof jobStatuses)[number]

/** 协议要求的最小模板结构；页面内容和其他模板字段由宿主渲染器解释。 */
export interface PrintDocument {
  /** 按打印顺序排列的页面对象，至少 1 页。 */
  pages: readonly object[]
}

/** 提交到客户端的模板和打印选项。 */
export interface PrintRequest {
  /** 份数，必须是正整数。 */
  copies: number
  /** 交给宿主渲染的模板。 */
  document: PrintDocument
  /** 本次业务提交的去重键，长度为 1–128；重试同一提交时复用。 */
  idempotencyKey: string
  /** 提供给模板渲染器的数据；没有数据时传入空对象。 */
  input: Record<string, unknown>
  /** 从打印机信息的 `name` 字段取得的队列名称，长度为 1–512。 */
  printerName: string
}

/** 不包含打印内容的任务快照。 */
export interface PrintJob {
  /** 创建时间，Unix 毫秒时间戳。 */
  createdAt: number
  /** 宿主记录的错误说明，存在时可用于诊断。 */
  error?: string
  /** 任务 ID，用于后续查询，与请求关联 ID 和去重键不同。 */
  id: string
  /** 提交任务时指定的系统队列名称。 */
  printerName: string
  /** 宿主队列为任务分配的顺序编号。 */
  sequence: number
  /** 宿主记录的任务来源。 */
  source: string
  /** 读取快照时任务所处的阶段。 */
  status: JobStatus
  /** 最近更新时间，Unix 毫秒时间戳。 */
  updatedAt: number
  /** 处理任务时记录的警告；没有警告时为空数组。 */
  warnings: string[]
}

/** 判断打印模板是否包含协议允许的页面集合。 */
function isPrintDocument(
  value: Record<string, unknown>,
): value is PrintDocument & Record<string, unknown> {
  return (
    Array.isArray(value.pages) &&
    value.pages.length >= 1 &&
    value.pages.every(isRecord)
  )
}

/**
 * 在 IPC 或 RPC 等边界校验打印请求的结构。通过校验不保证模板可渲染或打印机可用。
 *
 * @param value - 待校验的打印参数。
 * @param limits - 可选的宿主份数与页面数上限。
 * @returns 由协议字段组成的请求对象；模板和输入数据保留原对象。
 * @throws 协议错误（`INVALID_PARAMS`），当字段类型、长度、份数或页面集合无效时。
 * @example
 * ```ts
 * const request = parsePrintRequest(JSON.parse(body))
 * console.log(request.printerName, request.copies)
 * ```
 */
export function parsePrintRequest(
  value: unknown,
  limits?: Pick<PrintLimits, 'maxCopies' | 'maxPages'>,
): PrintRequest {
  const request = record(value)
  const document = record(request.document)
  if (
    !isPrintDocument(document) ||
    (limits && document.pages.length > limits.maxPages)
  ) {
    invalid()
  }

  return {
    copies: integer(request.copies, 1, limits?.maxCopies),
    document,
    idempotencyKey: text(request.idempotencyKey, 1, 128),
    input: record(request.input),
    printerName: text(request.printerName, 1, 512),
  }
}

export function decodeJob(value: unknown): PrintJob {
  const entry = record(value)
  const status = jobStatuses.find((item) => item === entry.status) ?? invalid()

  return {
    createdAt: integer(entry.createdAt),
    ...(entry.error === undefined ? {} : { error: text(entry.error) }),
    id: text(entry.id, 1, 128),
    printerName: text(entry.printerName, 1, 512),
    sequence: integer(entry.sequence),
    source: text(entry.source),
    status,
    updatedAt: integer(entry.updatedAt),
    warnings: array(entry.warnings, (item) => text(item)),
  }
}

export function decodePrinter(value: unknown): PrinterInfo {
  const entry = record(value)
  return {
    description: text(entry.description),
    displayName: text(entry.displayName),
    isDefault:
      typeof entry.isDefault === 'boolean' ? entry.isDefault : invalid(),
    name: text(entry.name, 1),
  }
}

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
  'canceled',
  'failed',
  'queued',
  'rendering',
  'submitted',
  'submitting',
  'unknown',
] as const

/**
 * 打印队列可观察的任务阶段。`queued` 等待处理，`rendering` 正在渲染，`submitting` 正在提交给系统。
 * `submitted` 表示系统已接收，并不证明实际出纸。`canceled` 表示系统报告任务已取消；
 * `failed` 表示处理失败，`unknown` 表示提交结果无法确认。
 */
export type JobStatus = (typeof jobStatuses)[number]

/** 协议要求的最小模板结构；页面内容和其他模板字段由宿主渲染器解释。 */
export interface PrintDocument {
  /** 按打印顺序排列的页面对象，至少 1 页。 */
  pages: readonly object[]
}

/** 打印模板、数据和目标设备。 */
export interface PrintPayload {
  /** 份数，必须是正整数。 */
  copies: number
  /** 交给宿主渲染的模板。 */
  document: PrintDocument
  /** 提供给模板渲染器的数据；没有数据时传入空对象。 */
  input: Record<string, unknown>
  /** 从打印机信息的 `name` 字段取得的队列名称，长度为 1–512。 */
  printerName: string
}

/** 桌面宿主队列使用的打印请求。 */
export interface PrintRequest extends PrintPayload {
  /** 宿主提交标识，长度为 1–128。 */
  idempotencyKey: string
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

/** 校验打印请求共有的模板、输入和目标。 */
function parsePrintDetails(
  request: Record<string, unknown>,
  limits?: Pick<PrintLimits, 'maxCopies' | 'maxPages'>,
): PrintPayload {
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
    input: record(request.input),
    printerName: text(request.printerName, 1, 512),
  }
}

/**
 * 校验网页提交的打印内容。提交标识由桌面服务管理。
 *
 * @param value - 待校验的打印内容。
 * @param limits - 可选的宿主份数与页面数上限。
 * @returns 由协议字段组成的打印内容，保留模板和输入对象。
 * @throws 收到提交标识或打印内容无效时抛出 INVALID_PARAMS 协议异常。
 * @example
 * const payload = parsePrintPayload({ copies: 1, document, input, printerName })
 */
export function parsePrintPayload(
  value: unknown,
  limits?: Pick<PrintLimits, 'maxCopies' | 'maxPages'>,
): PrintPayload {
  const request = record(value)
  if (Object.hasOwn(request, 'idempotencyKey')) {
    invalid()
  }
  return parsePrintDetails(request, limits)
}

/**
 * 校验桌面宿主队列使用的打印请求结构。
 *
 * @param value - 待校验的打印参数。
 * @param limits - 可选的宿主份数与页面数上限。
 * @returns 由协议字段组成的请求对象；模板和输入数据保留原对象。
 * @throws 字段类型、长度、份数或页面集合无效时抛出 `INVALID_PARAMS`。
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
  return {
    ...parsePrintDetails(request, limits),
    idempotencyKey: text(request.idempotencyKey, 1, 128),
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

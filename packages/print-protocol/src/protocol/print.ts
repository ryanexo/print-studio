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
  /** 平台提供的设备能力键值；键名由平台驱动定义，可能缺省。 */
  options?: Record<string, string>
}

export const jobStatuses = [
  'canceled',
  'failed',
  'previewing',
  'queued',
  'rendering',
  'submitted',
  'submitting',
  'unknown',
] as const

/**
 * 打印队列可观察的任务阶段。`queued` 等待处理，`rendering` 正在渲染，`previewing` 等待确认，`submitting` 正在提交给系统。
 * `submitted` 表示系统已接收，并不证明实际出纸。`canceled` 表示提交前或由系统取消；
 * `failed` 表示处理失败，`unknown` 表示提交结果无法确认。
 */
export type JobStatus = (typeof jobStatuses)[number]

/** 协议要求的最小模板结构；页面内容和其他模板字段由宿主渲染器解释。 */
export interface PrintDocument {
  /** 按打印顺序排列的页面对象，至少 1 页。 */
  pages: readonly object[]
}

/** 不经模板渲染的直接打印内容；与模板互斥。 */
export interface PrintContent {
  /** base64 编码的内容：`html` 为 UTF-8 文本，`pdf` 为原始 PDF 字节。 */
  data: string
  /** 内容类型。 */
  type: 'html' | 'pdf'
}

/** 可在打印参数中使用的只读标准纸型列表。 */
export const paperNames = Object.freeze([
  'A0',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  'A6',
  'Legal',
  'Letter',
  'Tabloid',
] as const)

const printModes = ['preview', 'silent'] as const
const paperOrientations = ['portrait', 'landscape'] as const
const pageParities = ['all', 'odd', 'even'] as const
const duplexModes = ['none', 'long-edge', 'short-edge'] as const
const scalingModes = ['fit', 'actual', 'shrink', 'custom'] as const

/** 宿主可识别的标准纸张名称。 */
export type PaperName = (typeof paperNames)[number]

/** 页码区间，从 1 开始，含首尾；单页时起止相同。 */
export interface PrintPageRange {
  from: number
  to: number
}

/** 缩放方式；只有自定义模式可指定百分比（整数 10–200）。 */
export type PrintScaling =
  { mode: 'actual' | 'fit' | 'shrink' } | { mode: 'custom'; percent: number }

/** 网页可指定的执行参数；设备设置受实际驱动能力限制。 */
export interface PrintSettings {
  /** 双面打印方向；`none` 为单面。 */
  duplex?: (typeof duplexModes)[number]
  /** 为 true 时以灰度打印。 */
  grayscale?: boolean
  /** 省略时预览并等待确认；`silent` 不显示预览。 */
  mode?: (typeof printModes)[number]
  /** 省略时沿用源页面方向。 */
  orientation?: (typeof paperOrientations)[number]
  /** 按原始页码筛选，不按选择后的顺序重新编号。 */
  pageParity?: (typeof pageParities)[number]
  /** 省略时选择所有页；指定时至少有一个区间。 */
  pageRanges?: PrintPageRange[]
  /** 可选的标准纸张名称；是否支持由实际设备决定。 */
  paperName?: PaperName
  /** 省略时按实际大小输出。 */
  scaling?: PrintScaling
}

/** 打印内容、数据和目标设备。 */
export interface PrintPayload {
  /** 不经模板渲染的直接打印内容；与 `document` 二选一。 */
  content?: PrintContent
  /** 份数，必须是正整数。 */
  copies: number
  /** 交给宿主渲染的模板；与 `content` 二选一。 */
  document?: PrintDocument
  /** 网页提供的提交去重键，长度为 1–128；省略时由提交令牌去重。同一键在宿主队列中永不二次打印。 */
  idempotencyKey?: string
  /** 提供给模板渲染器的数据；没有数据时传入空对象。 */
  input: Record<string, unknown>
  /** 可选的执行参数。 */
  options?: PrintSettings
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

/** 校验可省略的枚举值。 */
function optionalChoice<T>(
  value: unknown,
  choices: readonly T[],
): T | undefined {
  if (value === undefined) {
    return undefined
  }
  return choices.find((choice) => choice === value) ?? invalid()
}

/** 校验页码并合并重叠或相邻的范围。 */
function parsePageRanges(value: unknown): PrintPageRange[] | undefined {
  if (value === undefined) {
    return undefined
  }
  const ranges = array(value, (item) => {
    const range = record(item)
    const from = integer(range.from, 1)
    return { from, to: integer(range.to, from) }
  })
  if (ranges.length === 0) {
    invalid()
  }
  ranges.sort((a, b) => a.from - b.from)
  const merged: PrintPageRange[] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && range.from - last.to <= 1) {
      last.to = Math.max(last.to, range.to)
    } else {
      merged.push(range)
    }
  }
  return merged
}

/** 校验显式的缩放方式与百分比组合。 */
function parseScaling(value: unknown): PrintScaling | undefined {
  if (value === undefined) {
    return undefined
  }
  const scaling = record(value)
  const mode = optionalChoice(scaling.mode, scalingModes) ?? invalid()
  if (mode === 'custom') {
    return { mode, percent: integer(scaling.percent, 10, 200) }
  }
  return Object.hasOwn(scaling, 'percent') ? invalid() : { mode }
}

/**
 * 校验执行参数对象，合并重叠或相邻页码范围，不填充默认值。
 * @throws 参数无效时抛出 `INVALID_PARAMS`。
 */
export function parsePrintSettings(value: unknown): PrintSettings {
  const settings = record(value)
  if (
    settings.grayscale !== undefined &&
    typeof settings.grayscale !== 'boolean'
  ) {
    invalid()
  }
  if (Object.hasOwn(settings, 'scaleFactor')) {
    invalid()
  }

  const parsed: PrintSettings = {
    duplex: optionalChoice(settings.duplex, duplexModes),
    grayscale: settings.grayscale,
    mode: optionalChoice(settings.mode, printModes),
    orientation: optionalChoice(settings.orientation, paperOrientations),
    pageParity: optionalChoice(settings.pageParity, pageParities),
    pageRanges: parsePageRanges(settings.pageRanges),
    paperName: optionalChoice(settings.paperName, paperNames),
    scaling: parseScaling(settings.scaling),
  }
  return Object.fromEntries(
    Object.entries(parsed).filter(([, field]) => field !== undefined),
  )
}

/**
 * 根据实际分页后的正整数页数和可选筛选条件，返回按源页序排列的 1 基页码。
 * @throws 页数、范围或奇偶筛选无效，或筛选结果为空时抛出 `INVALID_PARAMS`。
 */
export function selectPrintPages(
  pageCount: number,
  settings: PrintSettings = {},
): number[] {
  integer(pageCount, 1)
  const ranges = parsePageRanges(settings.pageRanges) ?? [
    { from: 1, to: pageCount },
  ]
  const parity = optionalChoice(settings.pageParity, pageParities) ?? 'all'
  const remainder = parity === 'even' ? 0 : 1
  const selected: number[] = []
  for (const { from, to } of ranges) {
    if (to > pageCount) {
      invalid()
    }
    for (let page = from; page <= to; page++) {
      if (parity === 'all' || page % 2 === remainder) {
        selected.push(page)
      }
    }
  }
  return selected.length > 0 ? selected : invalid()
}

/** 校验直接打印内容。 */
function parsePrintContent(value: unknown): PrintContent {
  const content = record(value)
  const data = text(content.data, 1)
  if (data.length % 4 === 1 || /[^A-Za-z0-9+/=]/u.test(data)) {
    invalid()
  }
  const padding = data.indexOf('=')
  if (
    padding !== -1 &&
    (data.length % 4 !== 0 || !/^={1,2}$/u.test(data.slice(padding)))
  ) {
    invalid()
  }
  return {
    data,
    type:
      content.type === 'html' || content.type === 'pdf'
        ? content.type
        : invalid(),
  }
}

/** 校验打印请求共有的内容、输入和目标。 */
function parsePrintDetails(
  request: Record<string, unknown>,
  limits?: Pick<PrintLimits, 'maxCopies' | 'maxPages'>,
): PrintPayload {
  const hasDocument = Object.hasOwn(request, 'document')
  const hasContent = Object.hasOwn(request, 'content')
  if (hasDocument === hasContent) {
    // 模板与直接内容必须恰好提供其一。
    invalid()
  }
  let document: PrintDocument | undefined
  let content: PrintContent | undefined
  if (hasDocument) {
    const candidate = record(request.document)
    if (
      !isPrintDocument(candidate) ||
      (limits && candidate.pages.length > limits.maxPages)
    ) {
      invalid()
    }
    document = candidate
  } else {
    content = parsePrintContent(request.content)
  }

  return {
    copies: integer(request.copies, 1, limits?.maxCopies),
    ...(document === undefined ? {} : { document }),
    ...(content === undefined ? {} : { content }),
    input:
      content !== undefined && request.input === undefined
        ? {}
        : record(request.input),
    ...(request.options === undefined
      ? {}
      : { options: parsePrintSettings(request.options) }),
    printerName: decodePrinterName(request.printerName),
  }
}

/**
 * 校验网页提交的打印内容。网页可自带提交去重键，省略时由桌面服务按提交令牌去重；
 * 模板与直接打印内容必须恰好提供其一。
 *
 * @param value - 待校验的打印内容。
 * @param limits - 可选的宿主份数与页面数上限。
 * @returns 由协议字段组成的打印内容，保留模板、直接内容和输入对象。
 * @throws 打印内容或去重键无效时抛出 INVALID_PARAMS 协议异常。
 * @example
 * const payload = parsePrintPayload({ copies: 1, document, input, printerName })
 */
export function parsePrintPayload(
  value: unknown,
  limits?: Pick<PrintLimits, 'maxCopies' | 'maxPages'>,
): PrintPayload {
  const request = record(value)
  return {
    ...parsePrintDetails(request, limits),
    ...(request.idempotencyKey === undefined
      ? {}
      : { idempotencyKey: text(request.idempotencyKey, 1, 128) }),
  }
}

/**
 * 校验桌面宿主队列使用的打印请求结构。
 *
 * @param value - 待校验的打印参数。
 * @param limits - 可选的宿主份数与页面数上限。
 * @returns 由协议字段组成的请求对象；模板、直接内容和输入数据保留原对象。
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
    printerName: decodePrinterName(entry.printerName),
    sequence: integer(entry.sequence),
    source: text(entry.source),
    status,
    updatedAt: integer(entry.updatedAt),
    warnings: array(entry.warnings, (item) => text(item)),
  }
}

function decodePrinterName(value: unknown): string {
  return text(value, 1, 512)
}

export function decodePrinter(value: unknown): PrinterInfo {
  const entry = record(value)
  return {
    description: text(entry.description),
    displayName: text(entry.displayName),
    isDefault:
      typeof entry.isDefault === 'boolean' ? entry.isDefault : invalid(),
    name: decodePrinterName(entry.name),
    ...(entry.options === undefined
      ? {}
      : {
          options: Object.fromEntries(
            Object.entries(record(entry.options)).map(([key, item]) => {
              return [key, text(item)]
            }),
          ),
        }),
  }
}

import type {
  PrinterInfo,
  PrintPageRange,
  PrintSettings,
} from '@printstack/print-client/contracts'

import {
  DEFAULT_PRINT_LIMITS,
  parsePrintSettings,
} from '@printstack/print-client/contracts'

import { formatPageRanges } from '@/renderer/utils/print-settings-labels'

/** 打印界面的可编辑草稿，允许输入框保留尚未校验的字符串。 */
export interface PrintParameterDraft {
  color: 'colorPrint' | 'grayscale'
  duplex: NonNullable<PrintSettings['duplex']>
  mode: NonNullable<PrintSettings['mode']>
  orientation: 'source' | NonNullable<PrintSettings['orientation']>
  pageNumbers: string
  paperName: 'source' | NonNullable<PrintSettings['paperName']>
  parity: NonNullable<PrintSettings['pageParity']>
  percent: number | string
  rangeMode: 'all' | 'pages' | 'ranges'
  ranges: string
  scaling: NonNullable<PrintSettings['scaling']>['mode']
}

/** 以协议默认值填充编辑表单；纸张和方向仍允许沿用源文档。 */
export function printFormValues(settings?: PrintSettings): PrintParameterDraft {
  const ranges = settings?.pageRanges
  const onlyPages = ranges?.every(({ from, to }) => from === to)
  let rangeMode: PrintParameterDraft['rangeMode'] = 'all'
  if (ranges) {
    rangeMode = onlyPages ? 'pages' : 'ranges'
  }
  return {
    color: settings?.grayscale ? 'grayscale' : 'colorPrint',
    duplex: settings?.duplex ?? 'none',
    mode: settings?.mode ?? 'preview',
    orientation: settings?.orientation ?? 'source',
    pageNumbers: onlyPages && ranges ? formatPageRanges(ranges) : '',
    paperName: settings?.paperName ?? 'source',
    parity: settings?.pageParity ?? 'all',
    percent:
      settings?.scaling?.mode === 'custom' ? settings.scaling.percent : 100,
    rangeMode,
    ranges: ranges ? formatPageRanges(ranges) : '',
    scaling: settings?.scaling?.mode ?? 'actual',
  }
}

/** 解析逗号分隔的单页和闭区间，端点校验统一交给协议。 */
export function readRanges(
  value: unknown,
  mode: 'pages' | 'ranges' = 'ranges',
): PrintPageRange[] {
  if (typeof value !== 'string') {
    throw new Error('Invalid print page ranges')
  }
  return value.split(/[,，]/u).map((part) => {
    const match = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/u.exec(part)
    if (!match || (mode === 'pages' && match[2] !== undefined)) {
      throw new Error('Invalid print page ranges')
    }
    return { from: Number(match[1]), to: Number(match[2] ?? match[1]) }
  })
}

/** 将有效表单字段收敛为协议参数，不传递当前模式下隐藏的字段。 */
export function readPrintForm(values: PrintParameterDraft): PrintSettings {
  let pageRanges: PrintPageRange[] | undefined
  if (values.rangeMode === 'pages') {
    pageRanges = readRanges(values.pageNumbers, 'pages')
  } else if (values.rangeMode === 'ranges') {
    pageRanges = readRanges(values.ranges)
  }
  const scaling =
    values.scaling === 'custom'
      ? { mode: values.scaling, percent: Number(values.percent) }
      : { mode: values.scaling }
  return parsePrintSettings({
    duplex: values.duplex,
    grayscale: values.color === 'grayscale',
    mode: values.mode,
    orientation:
      values.orientation === 'source' ? undefined : values.orientation,
    pageParity: values.parity,
    pageRanges,
    paperName: values.paperName === 'source' ? undefined : values.paperName,
    scaling,
  })
}

/** 页码范围草稿的格式校验，供表单即时标注错误。 */
export function rangesValid(
  value: string,
  mode: 'pages' | 'ranges' = 'ranges',
): boolean {
  try {
    const ranges = readRanges(value, mode)
    return ranges.every(
      ({ from, to }) =>
        Number.isSafeInteger(from) &&
        Number.isSafeInteger(to) &&
        from >= 1 &&
        from <= to,
    )
  } catch {
    return false
  }
}

/** 自定义比例必须在协议允许的整数区间内。 */
export function percentValid(value: unknown): boolean {
  return (
    Number.isInteger(Number(value)) &&
    Number(value) >= 10 &&
    Number(value) <= 200
  )
}

/** 份数边界与本地提交请求一致。 */
export function copiesValid(value: number | string): boolean {
  const copies = Number(value)
  return (
    Number.isInteger(copies) &&
    copies >= 1 &&
    copies <= DEFAULT_PRINT_LIMITS.maxCopies
  )
}

/** 仅使用驱动明确上报的 IPP 能力；缺失或无法识别时保留未知。 */
export function printDeviceCapabilities(printer?: PrinterInfo) {
  const options = printer?.options
  const color = options?.['color-supported']?.trim().toLowerCase()
  const sides = options?.['sides-supported']?.toLowerCase().split(/[\s,]+/u)
  const duplex = sides?.some(
    (value) =>
      value === 'two-sided-long-edge' || value === 'two-sided-short-edge',
  )
  let colorSupported: boolean | undefined
  if (color === 'true') {
    colorSupported = true
  } else if (color === 'false') {
    colorSupported = false
  }
  const oneSided = sides?.includes('one-sided')
  let longEdge: boolean | undefined
  let shortEdge: boolean | undefined
  if (duplex) {
    longEdge = sides?.includes('two-sided-long-edge')
    shortEdge = sides?.includes('two-sided-short-edge')
  } else if (oneSided === true) {
    longEdge = false
    shortEdge = false
  }
  return { color: colorSupported, longEdge, shortEdge }
}

/** 将不支持的设备选项收敛为可提交选项；未知不做限制。 */
export function forPrintDevice(
  values: PrintParameterDraft,
  printer?: PrinterInfo,
): PrintParameterDraft {
  const capabilities = printDeviceCapabilities(printer)
  const unsupportedDuplex =
    (values.duplex === 'long-edge' && capabilities.longEdge === false) ||
    (values.duplex === 'short-edge' && capabilities.shortEdge === false)
  return {
    ...values,
    color: capabilities.color === false ? 'grayscale' : values.color,
    duplex: unsupportedDuplex ? 'none' : values.duplex,
  }
}

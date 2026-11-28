import type {
  PrintPageRange,
  PrintSettings,
} from '@printstack/print-client/contracts'
import type { SFormValues } from '@printstack/print-studio/ui'

import { parsePrintSettings } from '@printstack/print-client/contracts'

import { formatPageRanges } from '../workspace/print-settings-labels'

/** 以协议默认值填充编辑表单；纸张和方向仍允许沿用源文档。 */
export function printFormValues(settings?: PrintSettings): SFormValues {
  const ranges = settings?.pageRanges
  const single = ranges?.length === 1 && ranges[0].from === ranges[0].to
  let rangeMode = 'all'
  if (ranges) {
    rangeMode = single ? 'single' : 'ranges'
  }
  return {
    color: settings?.grayscale ? 'grayscale' : 'colorPrint',
    duplex: settings?.duplex ?? 'none',
    mode: settings?.mode ?? 'preview',
    orientation: settings?.orientation ?? 'source',
    paperName: settings?.paperName ?? 'source',
    parity: settings?.pageParity ?? 'all',
    percent:
      settings?.scaling?.mode === 'custom' ? settings.scaling.percent : 100,
    rangeMode,
    ranges: ranges ? formatPageRanges(ranges) : '',
    scaling: settings?.scaling?.mode ?? 'actual',
    single: single ? ranges[0].from : 1,
  }
}

/** 解析逗号分隔的单页和闭区间，端点校验统一交给协议。 */
export function readRanges(value: unknown): PrintPageRange[] {
  if (typeof value !== 'string') {
    throw new Error('Invalid print page ranges')
  }
  return value.split(/[,，]/u).map((part) => {
    const match = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/u.exec(part)
    if (!match) {
      throw new Error('Invalid print page ranges')
    }
    return { from: Number(match[1]), to: Number(match[2] ?? match[1]) }
  })
}

/** 将有效表单字段收敛为协议参数，不传递当前模式下隐藏的字段。 */
export function readPrintForm(values: SFormValues): PrintSettings {
  let pageRanges: PrintPageRange[] | undefined
  if (values.rangeMode === 'single') {
    const page = Number(values.single)
    pageRanges = [{ from: page, to: page }]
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
export function rangesValid(value: string): boolean {
  try {
    const ranges = readRanges(value)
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

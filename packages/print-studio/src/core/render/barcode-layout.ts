import JsBarcode from 'jsbarcode'

import type { Rect } from '../geometry'

import { trans } from '../../locales/runtime'
import { clamp, ptToMm } from '../units'

/** 条形码绘制参数。 */
export interface BarcodeOptions {
  background: string
  displayValue: boolean
  /** 码下文字字号（pt）。 */
  fontSize: number
  format: string
  lineColor: string
  /** 用户指定的最小留白（mm）。 */
  margin: number
  /** 对齐打印网格时须保留的码元下限（mm），由表格媒体列指定。 */
  minModuleMm?: number
  /** 未旋转元素在页面上的横坐标（mm），供打印网格定位。 */
  pageX?: number
}

/** JsBarcode 对象渲染器返回的分段编码，条纹以单个码元为单位。 */
interface Encoding {
  data: string
  options: { height: number; textAlign: string }
  text: string
}

/** 左右静默区以码元计，尺寸风险阈值以毫米计。 */
interface BarcodeRule {
  /** 分段码按每个数字的码元数对齐，单段码使用统一节距。 */
  grid?: { digitModules: number; kind: 'digits' } | { kind: 'uniform' }
  left: number
  minBarHeight?: number
  minModule: number
  right: number
}

// GS1 通用零售 POS 表 1 的最小尺寸；其他码制使用通用排版与识读风险阈值。
const retail = {
  grid: { digitModules: 7, kind: 'digits' },
  minBarHeight: 18.28,
  minModule: 0.264,
} as const
const fallbackRule: BarcodeRule = { left: 10, minModule: 0.15, right: 10 }
const formatRules = new Map<string, BarcodeRule>([
  ['CODE128', { ...fallbackRule, grid: { kind: 'uniform' }, minModule: 0.25 }],
  ['EAN8', { ...retail, left: 7, minBarHeight: 14.58, right: 7 }],
  ['EAN13', { ...retail, left: 11, right: 7 }],
  ['UPC', { ...retail, left: 9, right: 9 }],
])

type Size = Pick<Rect, 'height' | 'width'>

/** 相对元素左上角的物理布局。坐标、字号和尺寸统一使用毫米。 */
export interface BarcodeLayout extends Size {
  fontSize: number
  grid?: BarcodeRule['grid']
  labels: { text: string; x: number; y: number }[]
  /** 保留静区和用户留白后可容纳的最大码元，屏幕投影独立使用此宽度。 */
  maxModuleMm: number
  moduleMm: number
  segments: { data: string; height: number; x: number; y: number }[]
  warnings: string[]
}

/** 保留校验位、护栏及分段文字；编码错误由调用方展示无效内容占位。 */
function encode(value: string, options: BarcodeOptions): Encoding[] | null {
  const result: { encodings?: Encoding[] } = {}
  try {
    JsBarcode(result, value, {
      displayValue: options.displayValue,
      fontSize: 1,
      format: options.format,
      height: 1,
      textMargin: 0,
      width: 1,
    })
  } catch {
    return null
  }
  return result.encodings ?? null
}

/** 两侧留白分别取用户边距与码制静区的较大值，求四种约束下均能放入的最大码元。 */
function fitModule(
  width: number,
  count: number,
  margin: number,
  rule: BarcodeRule,
) {
  const { left, right } = rule
  return Math.min(
    width / (count + left + right),
    (width - margin) / (count + left),
    (width - margin) / (count + right),
    (width - 2 * margin) / count,
  )
}

/**
 * 小标签以 203 dpi 为参考。在接近 1.5 或 2 点时让每两个码元正好跨 3 或 4 点，
 * 避免窄条的取整误差沿整串漂移。最多收窄四分之一点，保留更宽条码的物理尺寸。
 */
function fitPrintGrid(
  maxMm: number,
  count: number,
  left: number,
  { minModuleMm = 0, pageX }: BarcodeOptions,
) {
  const dotMm = 25.4 / 203
  const dots = maxMm / dotMm
  const pitch = dots >= 2 ? 2 : 1.5
  const moduleMm = pitch * dotMm
  if (dots < pitch || dots - pitch > 0.25 || moduleMm < minModuleMm) {
    return { left, moduleMm: maxMm }
  }

  const slack = (maxMm - moduleMm) * count
  let offset = slack / 2
  if (pageX !== undefined && Number.isFinite(pageX)) {
    // 整点节距对齐点边界；半点节距让两组边界分别落在 1/4、3/4 点，避开取整临界位置。
    const start = (pageX + left + offset) / dotMm
    const aligned =
      pitch === 2 ? Math.round(start) : (Math.floor(start * 2) + 0.5) / 2
    offset = clamp(offset + (aligned - start) * dotMm, 0, slack)
  }
  return { left: left + offset, moduleMm }
}

/** 分段数字的排版区间；EAN/UPC 外侧数字复用静区下方空间，不额外占用码元。 */
function segmentFrames(
  segments: Encoding[],
  left: number,
  moduleMm: number,
  width: number,
) {
  let cursor = left
  return segments.map(({ data, options, text }) => {
    const x = cursor
    if (!data.includes('1')) {
      if (options.textAlign === 'left') {
        return { data: '', guard: false, text, width: left, x: 0 }
      }
      return { data: '', guard: false, text, width: width - x, x }
    }
    const span = data.length * moduleMm
    cursor += span
    return { data, guard: options.height > 1, text, width: span, x }
  })
}

/** 按实际码元与普通条高提示风险；推荐宽度包含两侧静区。 */
function sizeWarnings(
  rule: BarcodeRule,
  count: number,
  moduleMm: number,
  barHeight: number,
  margin: number,
) {
  const warnings: string[] = []
  const min = rule.minModule
  if (moduleMm + 1e-6 < min) {
    const width =
      count * min +
      Math.max(margin, rule.left * min) +
      Math.max(margin, rule.right * min)
    warnings.push(
      trans('elements.barcodeElement.narrowModule', {
        actual: moduleMm.toFixed(3),
        min,
        width: Math.ceil(width * 100 - 1e-6) / 100,
      }),
    )
  }
  if (rule.minBarHeight && barHeight + 1e-6 < rule.minBarHeight) {
    warnings.push(
      trans('elements.barcodeElement.shortBars', {
        actual: barHeight.toFixed(2),
        min: rule.minBarHeight,
      }),
    )
  }
  return warnings
}

/** 在分段宽度和净高的约束下为码下文字选择统一字号。 */
function fitLabelSize(
  frames: ReturnType<typeof segmentFrames>,
  available: number,
  options: BarcodeOptions,
): number {
  if (!options.displayValue || options.fontSize <= 0) {
    return 0
  }
  // 等宽粗体每字约 0.6 em，保留字间余量；小框内至少留三分之二净高给条纹。
  let size = Math.min(ptToMm(options.fontSize), available / 3.6)
  for (const frame of frames) {
    if (frame.text) {
      size = Math.min(size, frame.width / (frame.text.length * 0.65))
    }
  }
  return size
}

/** 按统一基线放置文字；护栏只伸入文字预留区。 */
function layoutSegments(
  frames: ReturnType<typeof segmentFrames>,
  moduleMm: number,
  height: number,
  vertical: number,
  options: BarcodeOptions,
) {
  const available = height - 2 * vertical
  const fontSize = fitLabelSize(frames, available, options)
  const barHeight = available - fontSize * 1.2
  const stripes: BarcodeLayout['segments'] = []
  const labels: BarcodeLayout['labels'] = []
  for (const frame of frames) {
    const extension = frame.guard ? Math.min(5 * moduleMm, fontSize * 0.6) : 0
    if (frame.data) {
      stripes.push({
        data: frame.data,
        height: barHeight + extension,
        x: frame.x,
        y: vertical,
      })
    }
    if (fontSize > 0 && frame.text) {
      labels.push({
        text: frame.text,
        x: frame.x + frame.width / 2,
        y: height - vertical - fontSize * 0.25,
      })
    }
  }
  return { barHeight, fontSize, labels, stripes }
}

/** 横向按编码及静区分配宽度，纵向独立排布条纹、护栏与码下文字。 */
export function layoutBarcode(
  value: string,
  options: BarcodeOptions,
  { height, width }: Size,
): BarcodeLayout | null {
  if (
    !value ||
    typeof options.format !== 'string' ||
    !options.format ||
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    !Number.isFinite(options.margin) ||
    !Number.isFinite(options.fontSize)
  ) {
    return null
  }
  const segments = encode(value, options)
  if (!segments) {
    return null
  }
  const count = segments.reduce(
    (sum, segment) =>
      sum + (segment.data.includes('1') ? segment.data.length : 0),
    0,
  )
  if (!count) {
    return null
  }
  const rule = formatRules.get(options.format.toUpperCase()) ?? fallbackRule
  const margin = Math.max(0, options.margin)
  // 留白超过整个框时优先保留可绘制区域，并单独提示边距冲突。
  const horizontal = 2 * margin < width ? margin : 0
  const vertical = 2 * margin < height ? margin : 0
  const maxModuleMm = fitModule(width, count, horizontal, rule)
  const inset = Math.max(horizontal, rule.left * maxModuleMm)
  const { left, moduleMm } =
    rule.grid?.kind === 'uniform'
      ? fitPrintGrid(maxModuleMm, count, inset, options)
      : { left: inset, moduleMm: maxModuleMm }
  const frames = segmentFrames(segments, left, moduleMm, width)
  const { barHeight, fontSize, labels, stripes } = layoutSegments(
    frames,
    moduleMm,
    height,
    vertical,
    options,
  )
  const warnings = sizeWarnings(rule, count, moduleMm, barHeight, margin)
  if (horizontal !== margin || vertical !== margin) {
    warnings.push(trans('elements.barcodeElement.marginOverflow'))
  }
  return {
    fontSize,
    grid: rule.grid,
    height,
    labels,
    maxModuleMm,
    moduleMm,
    segments: stripes,
    warnings,
    width,
  }
}

import LineBreaker from 'linebreak'

import type { TextWrapMode } from './text-wrap'

import { trans } from '../../locales/runtime'
import { createRenderCanvas, getRenderContext } from './canvas'
import { resolveTextWrapMode } from './text-wrap'

/**
 * 文本排版：字体样式构建、测量、换行。
 *
 * HTML 端由浏览器排版；PDF 端需要自行换行后逐行绘制（原生矢量文本）
 * 或在 Canvas 上光栅化（如中文文本）。
 */

/** 文本元素可选字体族列表：`label` 为本地化显示名，`value` 为 CSS font-family 值。 */
export const FONT_FAMILIES = [
  {
    get label() {
      return trans('core.textLayout.microsoftYahei')
    },
    value: 'Microsoft YaHei',
  },
  {
    get label() {
      return trans('core.textLayout.simSun')
    },
    value: 'SimSun',
  },
  {
    get label() {
      return trans('core.textLayout.simHei')
    },
    value: 'SimHei',
  },
  {
    get label() {
      return trans('core.textLayout.kaiTi')
    },
    value: 'KaiTi',
  },
  {
    get label() {
      return trans('core.textLayout.arial')
    },
    value: 'Arial',
  },
  {
    get label() {
      return trans('core.textLayout.timesNewRoman')
    },
    value: 'Times New Roman',
  },
  {
    get label() {
      return trans('core.textLayout.courierNew')
    },
    value: 'Courier New',
  },
  {
    get label() {
      return trans('core.textLayout.sansSerif')
    },
    value: 'sans-serif',
  },
  {
    get label() {
      return trans('core.textLayout.serif')
    },
    value: 'serif',
  },
  {
    get label() {
      return trans('core.textLayout.monospace')
    },
    value: 'monospace',
  },
]

/** 仅含拉丁字符（含 Latin-1 扩充）的文本可使用 PDF 内置字体。 */
const LATIN_ONLY = /^[\t\n\r\x20-\x7E\u00A0-\u00FF]*$/

/** 需要系统字体（必然非拉丁内置字体）的字族 */
const CJK_FAMILIES = new Set([
  'FangSong',
  'KaiTi',
  'Microsoft YaHei',
  'SimHei',
  'SimSun',
])

/** CSS 字体族到 PDF 内置字体名的映射。 */
export const PDF_BUILTIN_FONT: Record<string, string> = {
  Arial: 'helvetica',
  'Courier New': 'courier',
  monospace: 'courier',
  'sans-serif': 'helvetica',
  serif: 'times',
  'Times New Roman': 'times',
}

/** 文本样式的最小字段集，供本模块的测量与换行函数使用。 */
export interface TextStyleLike {
  /** CSS 字体族名称。 */
  fontFamily: string
  /** 字号（pt）；Canvas 测量以调用方的 sizePx 参数为准。 */
  fontSize: number
  /** 字体样式，如 `'italic'`；缺省按常规体处理。 */
  fontStyle?: string
  /** 字重（CSS `font-weight` 值，如 400、`'bold'`）。 */
  fontWeight: number | string
  /** 字间距（pt）；缺省按 0 处理。 */
  letterSpacing?: number
}

/** 判断文本是否仅含拉丁字符（含 Latin-1 扩充）。 */
export function isLatinOnly(text: string): boolean {
  return LATIN_ONLY.test(text)
}

/** 判断字体族是否为中文字族；中文字族的文本在 PDF 端按光栅化路径渲染。 */
export function isCjkFamily(family: string): boolean {
  return CJK_FAMILIES.has(family)
}

/** 构建 Canvas 测量用的 font 简写（sizePx 为 CSS 像素） */
export function buildFontCss(style: TextStyleLike, sizePx: number): string {
  const weight =
    typeof style.fontWeight === 'number'
      ? String(style.fontWeight)
      : style.fontWeight || '400'
  const fontStyle = style.fontStyle === 'italic' ? 'italic ' : ''
  return `${fontStyle}${weight} ${sizePx}px "${style.fontFamily}"`.trim()
}

let measureContext:
  CanvasRenderingContext2D | null | OffscreenCanvasRenderingContext2D = null

function getMeasureContext() {
  if (!measureContext) {
    measureContext = getRenderContext(createRenderCanvas(8, 8))
  }
  return measureContext
}

/**
 * 测量单行文本宽度（CSS 像素），含字间距（除最后一个字符外逐字符累加）。
 */
export function measureTextWidth(
  text: string,
  fontCss: string,
  letterSpacingPx: number,
): number {
  const ctx = getMeasureContext()
  ctx.font = fontCss
  const base = ctx.measureText(text).width
  if (letterSpacingPx === 0 || text.length === 0) {
    return base
  }
  return base + letterSpacingPx * (text.length - 1)
}

/** 行顶到 alphabetic 基线的距离，包含 CSS 行高分配的上下半行距。 */
export function measureTextBaselinePx(
  fontCss: string,
  fontSizePx: number,
  lineHeight: number,
): number {
  const ctx = getMeasureContext()
  ctx.font = fontCss
  ctx.textBaseline = 'alphabetic'
  const metrics = ctx.measureText('')
  // 旧引擎缺少字体边界度量时，仍按字号保留上下半行距。
  const ascent = metrics.fontBoundingBoxAscent ?? fontSizePx * 0.8
  const descent = metrics.fontBoundingBoxDescent ?? fontSizePx * 0.2
  return (fontSizePx * lineHeight + ascent - descent) / 2
}

/**
 * 单行省略：空白折叠为单个空格（对应 CSS nowrap），超宽时按字符截断并追加省略号。
 */
export function ellipsizeTextLine(
  text: string,
  fontCss: string,
  maxWidthPx: number,
  letterSpacingPx = 0,
): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  if (measureTextWidth(collapsed, fontCss, letterSpacingPx) <= maxWidthPx) {
    return collapsed
  }

  const chars = Array.from(collapsed)
  let end = chars.length
  while (end > 0) {
    const candidate = chars.slice(0, end).join('').trimEnd() + '…'
    if (measureTextWidth(candidate, fontCss, letterSpacingPx) <= maxWidthPx) {
      return candidate
    }

    end--
  }

  return '…'
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function* graphemeChunks(text: string): Iterable<string> {
  for (const { segment } of graphemes.segment(text)) {
    yield segment
  }
}

function* lineBreakChunks(text: string): Iterable<string> {
  const breaks = new LineBreaker(text)
  const segments = graphemes.segment(text)[Symbol.iterator]()
  let boundary = segments.next()
  let start = 0
  for (let next = breaks.nextBreak(); next; next = breaks.nextBreak()) {
    while (!boundary.done && boundary.value.index < next.position) {
      boundary = segments.next()
    }
    if (boundary.done || boundary.value.index === next.position) {
      yield text.slice(start, next.position)
      start = next.position
    }
  }
}

function trimLineEnd(value: string): string {
  // pre-wrap 的行尾空格可悬挂；不裁掉不换行空格等其他字符。
  return value.replace(/[ \t]+$/, '')
}

/**
 * 按自然或逐字断点换行；超宽模式只拆分整行也放不下的片段。
 *
 * @param maxWidthPx - 内容区宽度（CSS 像素）。
 * @returns 按绘制顺序排列的各行，空行用空字符串表示。
 * @example
 * ```ts
 * wrapTextLines('编号：\nA001', '12px sans-serif', 100)
 * ```
 */
export function wrapTextLines(
  text: string,
  fontCss: string,
  maxWidthPx: number,
  letterSpacingPx = 0,
  wrapMode?: TextWrapMode,
): string[] {
  const mode = resolveTextWrapMode(wrapMode)
  const fits = (value: string) =>
    measureTextWidth(trimLineEnd(value), fontCss, letterSpacingPx) <= maxWidthPx
  return text
    .split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/)
    .flatMap((paragraph) => Array.from(wrapParagraph(paragraph, mode, fits)))
}

function* wrapParagraph(
  paragraph: string,
  mode: TextWrapMode,
  fits: (text: string) => boolean,
): Iterable<string> {
  if (fits(paragraph)) {
    yield trimLineEnd(paragraph)
    return
  }

  const chunks =
    mode === 'character'
      ? graphemeChunks(paragraph)
      : lineBreakChunks(paragraph)
  let line = ''
  for (const chunk of chunks) {
    const candidate = line + chunk
    if (fits(candidate)) {
      line = candidate
      continue
    }
    if (line !== '') {
      yield trimLineEnd(line)
    }
    if (mode !== 'overflow' || fits(chunk)) {
      line = chunk
      continue
    }
    line = ''
    for (const grapheme of graphemeChunks(chunk)) {
      if (line !== '' && !fits(line + grapheme)) {
        yield trimLineEnd(line)
        line = ''
      }
      line += grapheme
    }
  }
  yield trimLineEnd(line)
}

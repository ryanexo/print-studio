/**
 * 文本样式构建：设计器预览与 HTML 解析器共用。
 *
 * pxPerMm 决定换算比例：设计画布缩放时传入当前值（PX_PER_MM * zoom），
 * HTML 输出使用默认值（CSS 的 mm / pt 本身就是物理单位，浏览器打印时
 * 自动对应真实尺寸）。
 */

import type { TextWrapMode } from '../../core/render/text-wrap'

import { isNoColor } from '../../core/render/color'
import { textWrapCss } from '../../core/render/text-wrap'
import { ptToPx } from '../../core/units'

/**
 * 文本元素属性：包含文本内容与排版样式。
 *
 * `fontSize` 与 `letterSpacing` 单位为 pt，`padding` 单位为 mm。
 *
 * @example
 * ```ts
 * const props: TextProps = {
 *   autoHeight: false,
 *   background: 'transparent',
 *   color: '#222222',
 *   fontFamily: 'Microsoft YaHei',
 *   fontSize: 10,
 *   fontStyle: 'normal',
 *   fontWeight: '400',
 *   letterSpacing: 0,
 *   lineHeight: 1.4,
 *   padding: 1,
 *   text: '收货人：{{ order.receiver }}',
 *   textAlign: 'left',
 *   textDecoration: 'none',
 *   verticalAlign: 'top',
 * }
 * ```
 */
export interface TextProps {
  /** 自动高度开关；开启后元素高度跟随内容实际渲染高度（通过 `measureTextHeightMm` 测量）。 */
  autoHeight: boolean
  /** 背景颜色（CSS 颜色字符串）；透明色值时不输出背景。 */
  background: string
  /** 文本颜色（CSS 颜色字符串）。 */
  color: string
  /** 字体名称，输出时自动附加 `sans-serif` 回退字体。 */
  fontFamily: string
  /** 字号，单位 pt。 */
  fontSize: number
  /** 字体风格，`'italic'` 为斜体，其余值按常规体渲染。 */
  fontStyle: string
  /** 字重（CSS `font-weight` 值，如 `'400'`、`'700'`）；为空时回退 `'400'`。 */
  fontWeight: string
  /** 字间距，单位 pt；为 `0` 时不输出额外字间距。 */
  letterSpacing: number
  /** 行高倍数（无单位）；小于等于 `0` 时回退为 `1.2`。 */
  lineHeight: number
  /** 内边距，单位 mm；大于 `0` 时生效。 */
  padding: number
  /** 文本内容，支持绑定表达式与换行符。 */
  text: string
  /** 水平对齐方式：`'left'` 左对齐、`'center'` 居中、`'right'` 右对齐、`'justify'` 两端对齐。 */
  textAlign: 'center' | 'justify' | 'left' | 'right'
  /** 文本装饰线：`'none'` 无、`'underline'` 下划线、`'line-through'` 删除线。 */
  textDecoration: 'line-through' | 'none' | 'underline'
  /** 垂直对齐方式：`'top'` 顶部对齐、`'middle'` 垂直居中、`'bottom'` 底部对齐。 */
  verticalAlign: 'bottom' | 'middle' | 'top'
  /** 自动换行的断点规则，缺省在超宽时拆分。 */
  wrapMode?: TextWrapMode
}

/**
 * 构建文本元素的 CSS 样式：字体、行高、对齐、内边距、背景等，
 * 设计器预览与 HTML 输出共用同一份结果。
 *
 * @param pxPerMm - 每毫米对应的 CSS 像素数；画布缩放预览传入当前值，
 * HTML 输出使用缺省值（CSS 的 mm / pt 本身是物理单位）。
 */
export function buildTextStyle(
  props: TextProps,
  pxPerMm = 96 / 25.4,
): Record<string, string> {
  const factor = pxPerMm / (96 / 25.4)
  let justifyContent = 'flex-start'
  if (props.verticalAlign === 'middle') {
    justifyContent = 'center'
  } else if (props.verticalAlign === 'bottom') {
    justifyContent = 'flex-end'
  }
  const style: Record<string, string> = {
    boxSizing: 'border-box',
    color: props.color,
    display: 'flex',
    flexDirection: 'column',
    fontFamily: `"${props.fontFamily}", sans-serif`,
    fontSize: `${ptToPx(props.fontSize) * factor}px`,
    fontWeight: String(props.fontWeight || '400'),
    height: '100%',
    justifyContent,
    lineHeight: String(props.lineHeight > 0 ? props.lineHeight : 1.2),
    overflow: 'hidden',
    textAlign: props.textAlign,
    width: '100%',
    ...textWrapCss(props.wrapMode),
  }
  if (props.fontStyle === 'italic') {
    style.fontStyle = 'italic'
  }
  if (props.letterSpacing) {
    style.letterSpacing = `${ptToPx(props.letterSpacing) * factor}px`
  }
  if (props.textDecoration !== 'none') {
    style.textDecoration = props.textDecoration
  }
  if (props.padding > 0) {
    style.padding = `${props.padding * pxPerMm}px`
  }
  if (!isNoColor(props.background)) {
    style.background = props.background
  }
  return style
}

/** 获取居中文本内容的水平偏移，抵消 CSS 行尾字距对对齐位置的影响。 */
export function resolveTextContentOffset(
  style: Record<string, string>,
): string | undefined {
  if (style.textAlign === 'center' && style.letterSpacing) {
    return `calc(${style.letterSpacing} / 2)`
  }
  return undefined
}

/**
 * 测量文本在指定宽度下的自然渲染高度（mm）：按同款样式离屏构建元素，
 * 量取浏览器实际布局高度。autoHeight 开启时元素高度据此跟随内容调整。
 */
export function measureTextHeightMm(
  text: string,
  props: TextProps,
  widthMm: number,
  pxPerMm = 96 / 25.4,
): number {
  const style = buildTextStyle(props, pxPerMm)
  const div = document.createElement('div')
  Object.assign(div.style, style, {
    height: 'auto',
    left: '-99999px',
    position: 'fixed',
    top: '0',
    visibility: 'hidden',
    width: `${widthMm * pxPerMm}px`,
  })
  div.textContent = text
  document.body.appendChild(div)
  const heightPx = div.offsetHeight
  div.remove()
  return heightPx / pxPerMm
}

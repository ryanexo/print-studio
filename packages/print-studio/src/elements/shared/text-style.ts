/**
 * 文本样式构建：设计器预览与 HTML 解析器共用。
 *
 * pxPerMm 决定换算比例：设计画布缩放时传入当前值（PX_PER_MM * zoom），
 * HTML 输出使用默认值（CSS 的 mm / pt 本身就是物理单位，浏览器打印时
 * 自动对应真实尺寸）。
 */

import { isNoColor } from '../../core/render/color'
import { ptToPx } from '../../core/units'

/** 文本元素属性：内容与排版样式；fontSize / letterSpacing 单位 pt，padding 单位 mm。 */
export interface TextProps {
  /** 自动高度：元素高度跟随内容实际渲染高度（measureTextHeightMm）。 */
  autoHeight: boolean
  background: string
  color: string
  fontFamily: string
  fontSize: number
  fontStyle: string
  fontWeight: string
  letterSpacing: number
  lineHeight: number
  padding: number
  text: string
  textAlign: 'center' | 'justify' | 'left' | 'right'
  textDecoration: 'line-through' | 'none' | 'underline'
  verticalAlign: 'bottom' | 'middle' | 'top'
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
    whiteSpace: 'pre-wrap',
    width: '100%',
    wordBreak: 'break-word',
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

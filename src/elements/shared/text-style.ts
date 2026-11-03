/**
 * 文本样式构建：设计器预览与 HTML 解析器共用。
 *
 * pxPerMm 决定换算比例：设计画布缩放时传入当前值（PX_PER_MM * zoom），
 * HTML 输出使用默认值（CSS 的 mm / pt 本身就是物理单位，浏览器打印时
 * 自动对应真实尺寸）。
 */

import { ptToPx } from '@/core/units'
import { isNoColor } from '@/core/render/color'

export interface TextProps {
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: string
  fontStyle: string
  color: string
  background: string
  textAlign: 'left' | 'center' | 'right' | 'justify'
  verticalAlign: 'top' | 'middle' | 'bottom'
  lineHeight: number
  letterSpacing: number
  textDecoration: 'none' | 'underline' | 'line-through'
  padding: number
  autoHeight: boolean
}

export function buildTextStyle(props: TextProps, pxPerMm = 96 / 25.4): Record<string, string> {
  const factor = pxPerMm / (96 / 25.4)
  const style: Record<string, string> = {
    'boxSizing': 'border-box',
    'width': '100%',
    'height': '100%',
    'overflow': 'hidden',
    'display': 'flex',
    'flexDirection': 'column',
    'fontFamily': `"${props.fontFamily}", sans-serif`,
    'fontSize': `${ptToPx(props.fontSize) * factor}px`,
    'fontWeight': String(props.fontWeight || '400'),
    'color': props.color,
    'lineHeight': String(props.lineHeight > 0 ? props.lineHeight : 1.2),
    'textAlign': props.textAlign,
    'whiteSpace': 'pre-wrap',
    'wordBreak': 'break-word',
    'justifyContent': props.verticalAlign === 'middle'
      ? 'center'
      : (props.verticalAlign === 'bottom' ? 'flex-end' : 'flex-start'),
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
 * 测量文本自然高度（mm），用于 autoHeight：编辑提交后把元素高度
 * 调整为内容的实际渲染高度，HTML / PDF 端无需再关心自适应。
 */
export function measureTextHeightMm(text: string, props: TextProps, widthMm: number, pxPerMm = 96 / 25.4): number {
  const div = document.createElement('div')
  const style = buildTextStyle(props, pxPerMm)
  for (const [key, value] of Object.entries(style)) {
    ;(div.style as unknown as Record<string, string>)[key] = value
  }
  div.style.position = 'fixed'
  div.style.left = '-99999px'
  div.style.top = '0'
  div.style.visibility = 'hidden'
  div.style.width = `${widthMm}mm`
  div.style.height = 'auto'
  div.textContent = text
  document.body.appendChild(div)
  const heightPx = div.offsetHeight
  div.remove()
  return heightPx / pxPerMm
}

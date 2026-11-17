/**
 * 文本样式构建：设计器预览与 HTML 解析器共用。
 *
 * pxPerMm 决定换算比例：设计画布缩放时传入当前值（PX_PER_MM * zoom），
 * HTML 输出使用默认值（CSS 的 mm / pt 本身就是物理单位，浏览器打印时
 * 自动对应真实尺寸）。
 */

import type { TextContent } from '@/core/render/rich-text'
import type { BrowserRichTextMeasurement } from '@/core/render/rich-text-browser'
import type {
  RichTextLayout,
  RichTextLayoutOptions,
} from '@/core/render/rich-text-layout'

import { isNoColor } from '@/core/render/color'
import {
  buildBrowserRichTextHtml,
  measureBrowserRichText,
} from '@/core/render/rich-text-browser'
import {
  layoutTextContent,
  scaleRichTextImageLine,
} from '@/core/render/rich-text-layout'
import { ptToPx } from '@/core/units'

export interface TextProps {
  autoHeight: boolean
  background: string
  color: string
  content: TextContent
  fontFamily: string
  fontSize: number
  fontStyle: string
  fontWeight: string
  fragment?: {
    end: number
    imageScales?: Record<string, number>
    start: number
  }
  letterSpacing: number
  lineHeight: number
  padding: number
  paginate: boolean
  textAlign: 'center' | 'justify' | 'left' | 'right'
  textDecoration: 'line-through' | 'none' | 'underline'
  verticalAlign: 'bottom' | 'middle' | 'top'
}

export function textLayoutOptions(
  props: TextProps,
  width: number,
): RichTextLayoutOptions {
  return {
    align: props.textAlign,
    color: props.color,
    fontFamily: props.fontFamily,
    fontSize: props.fontSize,
    fontStyle: props.fontStyle,
    fontWeight: props.fontWeight,
    letterSpacing: props.letterSpacing,
    lineHeight: Math.max(1, props.lineHeight),
    width: Math.max(0.01, width - props.padding * 2),
  }
}

export function layoutText(
  props: TextProps,
  width: number,
  measurement: BrowserRichTextMeasurement = 'lines',
): RichTextLayout {
  const options = textLayoutOptions(props, width)
  const html =
    props.content.format === 'rich'
      ? buildBrowserRichTextHtml(
          props.content.value,
          options,
          props.textDecoration,
        )
      : undefined
  const browserLayout = html
    ? measureBrowserRichText(
        html,
        options,
        props.fragment?.imageScales,
        props.fragment ? 'lines' : measurement,
      )
    : undefined
  const layout = browserLayout ?? layoutTextContent(props.content, options)
  if (html && !browserLayout) {
    layout.html = html
    layout.htmlOffset = 0
  }
  for (const [index, line] of layout.lines.entries()) {
    const scale = props.fragment?.imageScales?.[index]
    if (
      !browserLayout &&
      scale !== undefined &&
      scale > 0 &&
      scale <= 1 &&
      line.runs.length === 1 &&
      line.runs[0].image
    ) {
      layout.lines[index] = scaleRichTextImageLine(line, scale)
    }
  }
  if (!browserLayout) {
    let cursor = 0
    for (const line of layout.lines) {
      const delta = cursor - line.y
      line.runs.forEach((run) => {
        run.y += delta
      })
      line.y = cursor
      cursor += line.height
    }
  }
  const selected = props.fragment
    ? layout.lines.slice(props.fragment.start, props.fragment.end)
    : layout.lines
  const offset = selected[0]?.y ?? 0
  const lines = selected.map((line) => {
    return {
      ...line,
      runs: line.runs.map((run) => {
        return {
          ...run,
          style: {
            ...run.style,
            strike: run.style.strike || props.textDecoration === 'line-through',
            underline:
              run.style.underline || props.textDecoration === 'underline',
          },
          y: run.y - offset,
        }
      }),
      y: line.y - offset,
    }
  })
  return {
    ...layout,
    height: props.fragment
      ? lines.reduce((height, line) => height + line.height, 0)
      : layout.height,
    htmlClip: Boolean(props.fragment),
    htmlOffset: (layout.htmlOffset ?? 0) + offset,
    lines,
  }
}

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
    flexShrink: '0',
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
 * 测量文本自然高度（mm），用于 autoHeight：编辑提交后把元素高度
 * 调整为内容的实际渲染高度，HTML / PDF 端无需再关心自适应。
 */
export function measureTextHeightMm(
  text: string,
  props: TextProps,
  widthMm: number,
): number {
  const style = buildTextStyle(props)
  const div = document.createElement('div')
  Object.assign(div.style, style, {
    height: 'auto',
    left: '-99999px',
    position: 'fixed',
    top: '0',
    visibility: 'hidden',
    width: `${widthMm}mm`,
  })
  div.textContent = text
  document.body.appendChild(div)
  const height = div.offsetHeight / (96 / 25.4)
  div.remove()
  return height
}

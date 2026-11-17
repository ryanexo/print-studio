import type {
  RichTextLayout,
  RichTextLayoutOptions,
  RichTextLine,
  RichTextRun,
  RichTextRunStyle,
} from './rich-text-layout'

import { ptToPx, PX_PER_MM } from '../units'
import { styleToString } from './html'
import { sanitizeRichTextHtml } from './rich-text-html'

export type BrowserRichTextMeasurement = 'box' | 'lines'

/** 固定 CSS 像素布局，画布缩放仅作用于最终显示，避免 mm/px 混用。 */
export function buildBrowserRichTextHtml(
  content: string,
  options: RichTextLayoutOptions,
  decoration = 'none',
): string {
  const style = styleToString({
    all: 'initial',
    boxSizing: 'border-box',
    color: options.color,
    colorScheme: 'light',
    display: 'flow-root',
    flexShrink: '0',
    fontFamily: `"${options.fontFamily}", sans-serif`,
    fontSize: `${ptToPx(options.fontSize)}px`,
    fontStyle: options.fontStyle ?? 'normal',
    fontWeight: options.fontWeight ?? '400',
    letterSpacing: `${ptToPx(options.letterSpacing ?? 0)}px`,
    lineHeight: String(options.lineHeight),
    margin: '0',
    overflowWrap: 'anywhere',
    textAlign: options.align ?? 'left',
    textDecoration: decoration,
    whiteSpace: 'pre-wrap',
    width: `${options.width * PX_PER_MM}px`,
    wordBreak: 'normal',
  })
  return `<div xmlns="http://www.w3.org/1999/xhtml" class="rich-text__content" style="${style}">${sanitizeRichTextHtml(content)}</div>`
}

/** 普通预览和自动高度只测整体盒模型；分页与逐字绘制需要完整行盒。 */
export function measureBrowserRichText(
  html: string,
  options: RichTextLayoutOptions,
  imageScales?: Record<string, number>,
  measurement: BrowserRichTextMeasurement = 'lines',
): RichTextLayout | undefined {
  const needsLines = measurement === 'lines' || imageScales !== undefined
  if (
    typeof document === 'undefined' ||
    !document.body ||
    (needsLines &&
      (typeof Range === 'undefined' || !Range.prototype.getClientRects))
  ) {
    return undefined
  }
  const container = document.createElement('div')
  Object.assign(container.style, {
    left: '-100000px',
    pointerEvents: 'none',
    position: 'fixed',
    top: '0',
    visibility: 'hidden',
    width: `${options.width * PX_PER_MM}px`,
  })
  container.innerHTML = html
  document.body.append(container)
  try {
    const content = container.firstElementChild as HTMLElement
    let lines = needsLines ? measureLines(content, options) : []
    if (imageScales) {
      const images = Array.from(content.querySelectorAll('img'))
      let imageIndex = 0
      for (const [index, line] of lines.entries()) {
        for (const run of line.runs) {
          if (!run.image) {
            continue
          }
          const image = images[imageIndex++]
          const scale = imageScales[index]
          if (image && scale > 0 && scale < 1 && line.runs.length === 1) {
            image.style.width = `${run.width * scale * PX_PER_MM}px`
            image.style.height = `${(run.height ?? line.height) * scale * PX_PER_MM}px`
            image.style.minWidth = '0'
            image.style.minHeight = '0'
          }
        }
      }
      lines = measureLines(content, options)
    }
    const height = content.getBoundingClientRect().height / PX_PER_MM
    return {
      height,
      html: new XMLSerializer().serializeToString(content),
      htmlOffset: 0,
      letterSpacing: options.letterSpacing ?? 0,
      lines,
      width: options.width,
    }
  } finally {
    container.remove()
  }
}

function measureLines(
  content: HTMLElement,
  options: RichTextLayoutOptions,
): RichTextLine[] {
  const origin = content.getBoundingClientRect()
  const segments: { bottom: number; run: RichTextRun; top: number }[] = []
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const styles = new Map<
    Element,
    { href: string | undefined; lineHeight: number; style: RichTextRunStyle }
  >()

  function styleOf(element: Element) {
    const cached = styles.get(element)
    if (cached) {
      return cached
    }

    const css = getComputedStyle(element)
    const result = {
      href: element.closest('a')?.getAttribute('href') ?? undefined,
      lineHeight: Number.parseFloat(css.lineHeight),
      style: {
        background: css.backgroundColor,
        color: css.color,
        fontFamily: css.fontFamily,
        fontSize: Number.parseFloat(css.fontSize) * 0.75,
        fontStyle: css.fontStyle,
        fontWeight: css.fontWeight,
        strike: css.textDecorationLine.includes('line-through'),
        underline: css.textDecorationLine.includes('underline'),
      },
    }
    styles.set(element, result)
    return result
  }

  function add(
    rect: DOMRect,
    element: Element,
    text: string,
    image?: HTMLImageElement,
  ): void {
    if (
      rect.height <= 0 ||
      (rect.width <= 0 && !text && element.tagName !== 'BR')
    ) {
      return
    }
    const measuredStyle = styleOf(element)
    const leading = image
      ? 0
      : Math.max(0, (measuredStyle.lineHeight - rect.height) / 2) || 0
    const top = Math.max(0, (rect.top - leading - origin.top) / PX_PER_MM)
    const bottom = (rect.bottom + leading - origin.top) / PX_PER_MM
    const run: RichTextRun = {
      height: rect.height / PX_PER_MM,
      href: measuredStyle.href,
      style: measuredStyle.style,
      text,
      width: rect.width / PX_PER_MM,
      x: (rect.left - origin.left) / PX_PER_MM,
      y: (rect.top - origin.top) / PX_PER_MM,
    }
    if (image) {
      run.image = {
        alt: image.alt,
        height: run.height,
        src: image.getAttribute('src') ?? '',
        type: 'image',
        width: run.width,
      }
    }
    segments.push({ bottom, run, top })
  }

  function visit(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE && node.parentElement) {
      const text = node.textContent ?? ''
      const range = document.createRange()
      for (const part of segmenter.segment(text)) {
        range.setStart(node, part.index)
        range.setEnd(node, part.index + part.segment.length)
        for (const rect of Array.from(range.getClientRects())) {
          add(rect, node.parentElement, part.segment)
        }
      }
      return
    }
    if (node instanceof HTMLImageElement) {
      add(node.getBoundingClientRect(), node, '', node)
      return
    }
    if (
      node instanceof HTMLElement &&
      (node.tagName === 'BR' || !node.childNodes.length)
    ) {
      add(node.getBoundingClientRect(), node, '')
    }
    node.childNodes.forEach(visit)
  }
  visit(content)
  segments.sort(
    (first, second) => first.top - second.top || first.run.x - second.run.x,
  )
  const groups: { bottom: number; runs: RichTextRun[]; top: number }[] = []
  for (const segment of segments) {
    const previous = groups[groups.length - 1]
    const bottom = segment.run.y + (segment.run.height ?? 0)
    if (previous && segment.run.y < previous.bottom - 0.01) {
      previous.bottom = Math.max(previous.bottom, bottom)
      if (segment.run.text || segment.run.image) {
        previous.runs.push(segment.run)
      }
    } else {
      groups.push({
        bottom,
        runs: segment.run.text || segment.run.image ? [segment.run] : [],
        top: segment.top,
      })
    }
  }
  groups.forEach((group, index) => {
    if (index > 0) {
      group.top = Math.max(group.top, groups[index - 1].bottom)
    }
  })
  const height = origin.height / PX_PER_MM
  if (!groups.length) {
    return [{ height, runs: [], y: 0 }]
  }
  return groups.map((group, index) => {
    const lineTop = index === 0 ? 0 : group.top
    return {
      align: options.align,
      height: (groups[index + 1]?.top ?? height) - lineTop,
      runs: group.runs,
      y: lineTop,
    }
  })
}

import type { jsPDF } from 'jspdf'
/**
 * PDF 解析器：把打印文档绘制为 PDF（jsPDF，毫米坐标）。
 *
 * 默认无旋转的元素走元素定义的 toPdf（矢量 / 高质量文本）；
 * 旋转或声明 rasterizePdf 的元素走 HTML 光栅化路径：把同一份 toHtml 输出
 * 经 SVG foreignObject 绘制到离屏 Canvas（默认 300dpi）再嵌入 PDF，
 * 因此任何元素类型旋转后都能正确输出，无需每种元素单独处理旋转。
 *
 * jspdf 通过 loadJspdf 懒加载，parse 时才拉取，不进入首屏 chunk。
 */

import type { ElementRegistry } from '@/core/element-registry'
import type { Rect } from '@/core/geometry'
import type { RenderProgress } from '@/core/render/render-task'
import type { ElementNode, PageNode, PrintDocument } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import { DesignerException } from '@/core/errors'
import { rotatedAabb, rotatePointAround } from '@/core/geometry'
import { resolvePageBackground } from '@/core/render/color'
import { reportElementFailure } from '@/core/render/element-warning'
import { escapeHtml, styleToString } from '@/core/render/html'
import { imageToDataUrl, loadImageElement } from '@/core/render/image'
import { loadJspdf } from '@/core/render/jspdf-loader'
import {
  CSS_PX_PER_MM,
  PdfDraw,
  RASTER_PX_PER_MM,
} from '@/core/render/pdf-draw'
import { waitIfRenderPaused, yieldRenderTask } from '@/core/render/render-task'
import { loadRichTextImage } from '@/core/render/rich-text-image'
import { trans } from '@/locales/runtime'

import type { DocumentParser } from '../types'

export interface PdfParseOptions {
  fontCss?: string
  imageLoadTimeoutMs?: number
  onProgress?: (progress: RenderProgress) => void
  onWarning?: (message: string) => void
  /** 光栅化密度（每毫米像素），默认 300dpi */
  rasterPxPerMm?: number
  signal?: AbortSignal
  waitIfPaused?: () => Promise<void>
}

/** HTML 光栅化后补回可点击的 HTTP(S) 链接；位置与最终元素外壳一致。 */
function appendHtmlLinks(
  pdf: jsPDF,
  inner: string,
  shellStyle: Record<string, string>,
  node: ElementNode,
): void {
  const container = globalThis.document.createElement('div')
  Object.assign(container.style, {
    height: `${node.height}mm`,
    left: '-100000px',
    position: 'fixed',
    top: '0',
    visibility: 'hidden',
    width: `${node.width}mm`,
  })
  container.innerHTML = `<div style="${styleToString({ ...shellStyle, left: '0', top: '0', transform: 'none' })}">${inner}</div>`
  globalThis.document.body.append(container)
  try {
    const origin = container.getBoundingClientRect()
    for (const anchor of container.querySelectorAll('a[href]')) {
      const href = anchor.getAttribute('href') ?? ''
      if (!/^https?:\/\//iu.test(href)) {
        continue
      }
      for (const rect of Array.from(anchor.getClientRects())) {
        const visible = clipLinkRect(rect, anchor, container)
        const left = Math.max(0, (visible.x - origin.left) / CSS_PX_PER_MM)
        const top = Math.max(0, (visible.y - origin.top) / CSS_PX_PER_MM)
        const right = Math.min(
          node.width,
          (visible.x + visible.width - origin.left) / CSS_PX_PER_MM,
        )
        const bottom = Math.min(
          node.height,
          (visible.y + visible.height - origin.top) / CSS_PX_PER_MM,
        )
        if (right > left && bottom > top) {
          const center = rotatePointAround(
            { x: (left + right) / 2, y: (top + bottom) / 2 },
            { x: node.width / 2, y: node.height / 2 },
            node.rotation,
          )
          const bounds = rotatedAabb(
            { height: bottom - top, width: right - left, x: left, y: top },
            node.rotation,
          )
          pdf.link(
            node.x + center.x - bounds.width / 2,
            node.y + center.y - bounds.height / 2,
            bounds.width,
            bounds.height,
            { url: href },
          )
        }
      }
    }
  } finally {
    container.remove()
  }
}

function clipLinkRect(
  rect: DOMRect,
  anchor: Element,
  container: HTMLElement,
): Rect {
  let left = rect.left
  let top = rect.top
  let right = rect.right
  let bottom = rect.bottom
  let ancestor = anchor.parentElement
  while (ancestor && ancestor !== container) {
    const style = getComputedStyle(ancestor)
    const bounds = ancestor.getBoundingClientRect()
    if (style.overflowX !== 'visible') {
      left = Math.max(left, bounds.left)
      right = Math.min(right, bounds.right)
    }
    if (style.overflowY !== 'visible') {
      top = Math.max(top, bounds.top)
      bottom = Math.min(bottom, bounds.bottom)
    }
    ancestor = ancestor.parentElement
  }
  return { height: bottom - top, width: right - left, x: left, y: top }
}

async function embedHtmlImages(
  html: string,
  imageLoadTimeoutMs: number | undefined,
  signal?: AbortSignal,
  onWarning?: (message: string) => void,
): Promise<string> {
  const fragment = new DOMParser().parseFromString(
    `<div xmlns="http://www.w3.org/1999/xhtml">${html}</div>`,
    'application/xhtml+xml',
  )
  const sources = [
    ...new Set(
      Array.from(
        fragment.querySelectorAll('img[data-rich-text-image]'),
        (image) => image.getAttribute('src') ?? '',
      ),
    ),
  ]
  const embeddedImages = new Map<string, string | undefined>()
  let nextSource = 0
  await Promise.all(
    Array.from({ length: Math.min(4, sources.length) }, async () => {
      while (nextSource < sources.length) {
        const source = sources[nextSource++]
        const embedded = await embedRichTextImage(
          source,
          imageLoadTimeoutMs,
          signal,
        )
        embeddedImages.set(source, embedded)
      }
    }),
  )
  for (const image of Array.from(fragment.querySelectorAll('img'))) {
    const source = image.getAttribute('src') ?? ''
    if (image.hasAttribute('data-rich-text-image')) {
      const embedded = embeddedImages.get(source)
      if (embedded) {
        image.setAttribute('src', embedded)
      } else {
        const placeholder = fragment.createElementNS(
          'http://www.w3.org/1999/xhtml',
          'span',
        )
        placeholder.setAttribute(
          'style',
          `${image.getAttribute('style') ?? ''};overflow:hidden;background:#f3f3f3;color:#666666`,
        )
        placeholder.textContent =
          image.getAttribute('alt') || trans('core.image.loadFailedHint')
        image.replaceWith(placeholder)
        onWarning?.(trans('core.image.loadFailed', { imageUrl: source }))
      }
      continue
    }
    const embedded = await imageToDataUrl(source, signal, imageLoadTimeoutMs)
    if (!embedded) {
      throw new DesignerException(
        trans('core.image.loadFailed', { imageUrl: source }),
        { code: 'render.image-load-failed' },
      )
    }
    image.setAttribute('src', embedded)
  }
  return new XMLSerializer().serializeToString(fragment.documentElement)
}

async function embedRichTextImage(
  source: string,
  imageLoadTimeoutMs: number | undefined,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const loaded = await loadRichTextImage(source, signal, imageLoadTimeoutMs)
  if (!loaded) {
    return undefined
  }
  try {
    const scale = Math.min(
      1,
      4096 / Math.max(loaded.naturalWidth, loaded.naturalHeight),
      Math.sqrt(8000000 / (loaded.naturalWidth * loaded.naturalHeight)),
    )
    const canvas = globalThis.document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(loaded.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(loaded.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (context) {
      context.drawImage(loaded, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/png')
    }
  } catch {
    signal?.throwIfAborted()
  }
  return undefined
}

export class PdfParser implements DocumentParser<Blob, PdfParseOptions> {
  readonly id = 'pdf'

  get label(): string {
    return trans('parser.pdfParser.displayName')
  }
  constructor(private elements: ElementRegistry = elementRegistry) {}

  async parse(
    document: PrintDocument,
    options: PdfParseOptions = {},
  ): Promise<Blob> {
    if (document.pages.length === 0) {
      throw new DesignerException(trans('parser.pdfParser.emptyDocument'), {
        code: 'parse.no-pages',
        detail: trans('parser.pdfParser.emptyDocumentDetail'),
      })
    }
    const rasterPxPerMm = options.rasterPxPerMm ?? RASTER_PX_PER_MM
    options.signal?.throwIfAborted()
    const first = document.pages[0]
    const jspdf = await loadJspdf()
    const pdf = new jspdf.jsPDF({
      compress: true,
      format: [first.width, first.height],
      orientation: first.width > first.height ? 'landscape' : 'portrait',
      unit: 'mm',
    })
    const draw = new PdfDraw(pdf, jspdf.GState)

    for (const [pageIndex, page] of document.pages.entries()) {
      options.signal?.throwIfAborted()
      if (pageIndex > 0) {
        pdf.addPage(
          [page.width, page.height],
          page.width > page.height ? 'landscape' : 'portrait',
        )
      }
      await this.renderPage(pdf, draw, page, document, rasterPxPerMm, options)
      options.onProgress?.({
        completed: pageIndex + 1,
        stage: 'render',
        total: document.pages.length,
      })
      await waitIfRenderPaused(options.waitIfPaused)
      await yieldRenderTask(options.signal)
    }
    options.onProgress?.({ completed: 1, stage: 'serialize', total: 1 })
    return pdf.output('blob')
  }

  /** 同一份 toHtml 输出 → SVG foreignObject → Canvas → PDF，统一处理盒模型与旋转。 */
  private async drawHtml(
    pdf: jsPDF,
    node: ElementNode,
    page: PageNode,
    document: PrintDocument,
    rasterPxPerMm: number,
    options: PdfParseOptions,
  ): Promise<void> {
    const definition = this.elements.get(node.type)
    if (!definition) {
      throw new Error(
        trans('core.documentModel.unregisteredElementType', {
          elementType: node.type,
        }),
      )
    }
    let inner: string
    try {
      inner = definition.toHtml({
        document,
        node,
        onWarning: options.onWarning,
        page,
        props: node.props,
      })
    } catch (error) {
      throw new DesignerException(
        trans('parser.pdfParser.rotatedElementRasterizationFailed', {
          elementId: node.id,
          elementType: node.type,
        }),
        { cause: error, code: 'render.pdf-rotated-element-failed' },
      )
    }
    inner = await embedHtmlImages(
      inner,
      options.imageLoadTimeoutMs,
      options.signal,
      options.onWarning,
    )
    const aabb = rotatedAabb(
      { height: node.height, width: node.width, x: node.x, y: node.y },
      node.rotation,
    )
    // 参数 document（PrintDocument）遮蔽了全局 document，DOM 访问走 globalThis
    const canvas = globalThis.document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(aabb.width * rasterPxPerMm))
    canvas.height = Math.max(1, Math.round(aabb.height * rasterPxPerMm))
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new DesignerException(
        trans('parser.pdfParser.rotatedElementRasterizationFailed', {
          elementId: node.id,
          elementType: node.type,
        }),
        { code: 'render.pdf-rotated-element-failed' },
      )
    }
    ctx.scale(rasterPxPerMm, rasterPxPerMm)
    // 透明度由 renderPage 的页面级 GState 统一施加一次，canvas 保持不透明，
    // 避免与 GState 叠加造成透明度平方（0.5 → 0.25）

    // 元素在包围盒内的相对位置（保持旋转中心一致）
    const shellStyle: Record<string, string> = {
      height: `${round(node.height)}mm`,
      left: `${round(node.x - aabb.x)}mm`,
      position: 'absolute',
      top: `${round(node.y - aabb.y)}mm`,
      transform: `rotate(${round(node.rotation)}deg)`,
      width: `${round(node.width)}mm`,
    }
    const host = [
      `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${round(aabb.width)}mm;height:${round(aabb.height)}mm;">`,
      `<style>${escapeHtml(options.fontCss ?? '')}</style>`,
      `<div style="${styleToString(shellStyle)}">${inner}</div>`,
      '</div>',
    ].join('')
    // SVG 视口 = 光栅像素（rasterPxPerMm），viewBox = CSS 像素：foreignObject
    // 内的 mm 长度按 CSS 参考密度（96dpi）布局，映射进 viewBox 后恰好铺满
    // 整个视口，再经 drawImage 以光栅密度绘制到 PDF，内容尺寸与 HTML 端一致。
    const viewWidth = Math.max(1, round(aabb.width * CSS_PX_PER_MM))
    const viewHeight = Math.max(1, round(aabb.height * CSS_PX_PER_MM))
    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${viewWidth} ${viewHeight}">`,
      `<foreignObject width="100%" height="100%">${host}</foreignObject>`,
      '</svg>',
    ].join('')

    try {
      const image = await loadImageElement(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
        options.signal,
        options.imageLoadTimeoutMs,
      )
      ctx.drawImage(image, 0, 0, aabb.width, aabb.height)
      pdf.addImage(canvas, 'PNG', aabb.x, aabb.y, aabb.width, aabb.height)
      if (inner.includes('href=')) {
        appendHtmlLinks(pdf, inner, shellStyle, node)
      }
    } catch (error) {
      throw new DesignerException(
        trans('parser.pdfParser.rotatedElementRasterizationFailed', {
          elementId: node.id,
          elementType: node.type,
        }),
        { cause: error, code: 'render.pdf-rotated-element-failed' },
      )
    }
  }

  private async renderPage(
    pdf: jsPDF,
    draw: PdfDraw,
    page: PageNode,
    document: PrintDocument,
    rasterPxPerMm: number,
    options: PdfParseOptions,
  ): Promise<void> {
    const background = resolvePageBackground(page.background)
    if (background !== '#ffffff') {
      draw.rect(0, 0, page.width, page.height, { fill: background })
    }
    for (const [index, node] of page.elements.entries()) {
      options.signal?.throwIfAborted()
      if (!node.visible) {
        continue
      }
      const definition = this.elements.get(node.type)
      if (!definition) {
        reportElementFailure(
          node,
          new Error(
            trans('core.documentModel.unregisteredElementType', {
              elementType: node.type,
            }),
          ),
          options.onWarning,
        )
        continue
      }
      pdf.saveGraphicsState()
      try {
        draw.setElementOpacity(node.opacity)
        if (Math.abs(node.rotation) > 0.01 || definition.rasterizePdf?.(node)) {
          await this.drawHtml(pdf, node, page, document, rasterPxPerMm, options)
        } else {
          await definition.toPdf({
            document,
            draw,
            imageLoadTimeoutMs: options.imageLoadTimeoutMs,
            node,
            onWarning: options.onWarning,
            page,
            pdf,
            props: node.props,
            signal: options.signal,
          })
        }
      } catch (error) {
        options.signal?.throwIfAborted()
        reportElementFailure(node, error, options.onWarning)
      } finally {
        pdf.restoreGraphicsState()
        draw.resetElementOpacity()
      }
      if (index % 4 === 3) {
        await waitIfRenderPaused(options.waitIfPaused)
        await yieldRenderTask(options.signal)
      }
    }
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

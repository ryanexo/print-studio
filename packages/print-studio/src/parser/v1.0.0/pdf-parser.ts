/**
 * PDF 解析器：把打印文档绘制为 PDF（毫米坐标）。
 *
 * 无旋转的元素走元素定义的 toPdf（矢量 / 高质量文本）；
 * 旋转元素统一走光栅化路径：把该元素的 HTML（同一份 toHtml 输出）
 * 经 SVG foreignObject 绘制到离屏 Canvas（默认 300dpi）再嵌入 PDF，
 * 任意元素类型旋转后都能正确输出。
 *
 * pdf-lib 在解析时懒加载。
 */

import type {
  ElementDefinition,
  ElementRegistry,
} from '../../core/element-registry'
import type { RenderProgress } from '../../core/render/render-task'
import type { ElementNode, PageNode, PrintDocument } from '../../core/types'
import type { DocumentParser } from '../types'

import { elementRegistry } from '../../core/element-registry'
import { DesignerException } from '../../core/errors'
import { rotatedAabb, unionRects } from '../../core/geometry'
import { resolvePageBackground } from '../../core/render/color'
import { reportElementFailure } from '../../core/render/element-warning'
import { escapeHtml, styleToString } from '../../core/render/html'
import { imageToDataUrl, loadImageElement } from '../../core/render/image'
import { PdfDraw, RASTER_PX_PER_MM } from '../../core/render/pdf-draw'
import { loadPdfLib } from '../../core/render/pdf-lib-loader'
import {
  waitIfRenderPaused,
  yieldRenderTask,
} from '../../core/render/render-task'
import { mmToPt, mmToPx, round } from '../../core/units'
import { trans } from '../../locales/runtime'

/** PDF 解析选项。 */
export interface PdfParseOptions {
  /** 注入光栅化 HTML 的字体 CSS（如 `prepareFonts` 返回的内嵌 `@font-face`）。 */
  fontCss?: string
  /** 单张图片加载与解码的等待上限（毫秒）。 */
  imageLoadTimeoutMs?: number
  /** 渲染进度回调，按页上报 render 阶段、整体上报 serialize 阶段。 */
  onProgress?: (progress: RenderProgress) => void
  /** 解析告警出口（未注册元素类型、元素渲染失败等）。 */
  onWarning?: (message: string) => void
  /** 光栅化密度（每毫米像素），默认 300dpi */
  rasterPxPerMm?: number
  /** 外部取消信号；中止后解析以中止原因拒绝。 */
  signal?: AbortSignal
  /** 暂停等待钩子：在分批渲染间调用，返回的 Promise 兑现后继续。 */
  waitIfPaused?: () => Promise<void>
}

/** 将光栅化 HTML 片段中的图片地址替换为 dataURL 内嵌，保证 SVG 绘制时图片可用。 */
async function embedHtmlImages(
  html: string,
  imageLoadTimeoutMs: number | undefined,
  signal?: AbortSignal,
): Promise<string> {
  const fragment = new DOMParser().parseFromString(
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%">${html}</div>`,
    'application/xhtml+xml',
  )
  for (const image of Array.from(fragment.querySelectorAll('img'))) {
    const source = image.getAttribute('src') ?? ''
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

/**
 * PDF 解析器：把打印文档逐页绘制为 PDF Blob；空文档抛领域异常（code `parse.no-pages`）。
 */
export class PdfParser implements DocumentParser<Blob, PdfParseOptions> {
  readonly id = 'pdf'

  get label(): string {
    return trans('parser.pdfParser.displayName')
  }
  constructor(private elements: ElementRegistry = elementRegistry) {}

  /**
   * 将文档逐页绘制为 PDF。
   *
   * @param document - 待解析的打印文档。
   * @param options - 解析选项：字体 CSS、光栅化密度、进度、告警、取消与暂停控制。
   * @returns PDF 二进制内容。
   * @throws DesignerException 文档无页面时抛出（code `parse.no-pages`）。
   */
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
    const pdfLib = await loadPdfLib()
    const pdf = await pdfLib.PDFDocument.create()

    for (const [pageIndex, page] of document.pages.entries()) {
      options.signal?.throwIfAborted()
      const pdfPage = pdf.addPage([mmToPt(page.width), mmToPt(page.height)])
      const draw = new PdfDraw(pdf, pdfPage, pdfLib)
      await this.renderPage(draw, page, document, rasterPxPerMm, options)
      options.onProgress?.({
        completed: pageIndex + 1,
        stage: 'render',
        total: document.pages.length,
      })
      await waitIfRenderPaused(options.waitIfPaused)
      await yieldRenderTask(options.signal)
    }
    options.onProgress?.({ completed: 1, stage: 'serialize', total: 1 })
    const bytes = await pdf.save()
    options.signal?.throwIfAborted()
    return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  }

  /** 旋转元素：同一份 toHtml 输出 → SVG foreignObject → Canvas → PDF */
  private async drawRotated(
    draw: PdfDraw,
    definition: ElementDefinition,
    node: ElementNode,
    page: PageNode,
    document: PrintDocument,
    rasterPxPerMm: number,
    options: PdfParseOptions,
  ): Promise<void> {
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
    )
    const rotatedBounds = rotatedAabb(node, node.rotation)
    const layoutBounds = definition.getLayoutBounds?.(node)
    // 异形元素可能绘制到节点矩形外，不让光栅画布裁掉该部分。
    const aabb = layoutBounds
      ? (unionRects([rotatedBounds, layoutBounds]) ?? rotatedBounds)
      : rotatedBounds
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
    const viewWidth = Math.max(1, round(mmToPx(aabb.width)))
    const viewHeight = Math.max(1, round(mmToPx(aabb.height)))
    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${viewWidth} ${viewHeight}">`,
      `<foreignObject width="${viewWidth}" height="${viewHeight}">${host}</foreignObject>`,
      '</svg>',
    ].join('')

    try {
      const image = await loadImageElement(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
        options.signal,
        options.imageLoadTimeoutMs,
      )
      ctx.drawImage(image, 0, 0, aabb.width, aabb.height)
      await draw.image(canvas, 'PNG', aabb.x, aabb.y, aabb.width, aabb.height)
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

  /** 绘制单个页面：先铺页面背景，再按元素绘制（无旋转走 toPdf，有旋转走光栅化）。 */
  private async renderPage(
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
      try {
        await draw.withElementOpacity(node.opacity, async () => {
          if (Math.abs(node.rotation) > 0.01) {
            await this.drawRotated(
              draw,
              definition,
              node,
              page,
              document,
              rasterPxPerMm,
              options,
            )
            return
          }
          await definition.toPdf({
            document,
            draw,
            imageLoadTimeoutMs: options.imageLoadTimeoutMs,
            node,
            onWarning: options.onWarning,
            page,
            pdf: draw.pdf,
            pdfPage: draw.page,
            props: node.props,
            signal: options.signal,
          })
        })
      } catch (error) {
        options.signal?.throwIfAborted()
        reportElementFailure(node, error, options.onWarning)
      }
      if (index % 4 === 3) {
        await waitIfRenderPaused(options.waitIfPaused)
        await yieldRenderTask(options.signal)
      }
    }
  }
}

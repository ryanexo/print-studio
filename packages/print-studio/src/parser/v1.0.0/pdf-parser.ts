/**
 * PDF 解析器：把打印文档绘制为 PDF（毫米坐标）。
 *
 * 元素通过 toPdf 绘制，旋转使用 PDF 原生坐标变换。
 */

import type { ElementRegistry } from '../../core/element-registry'
import type { RenderProgress } from '../../core/render/render-task'
import type { PageNode, PrintDocument } from '../../core/types'
import type { DocumentParser } from '../types'

import { elementRegistry } from '../../core/element-registry'
import { DesignerException } from '../../core/errors'
import { resolvePageBackground } from '../../core/render/color'
import { reportElementFailure } from '../../core/render/element-warning'
import { PdfDraw } from '../../core/render/pdf-draw'
import { loadPdfLib } from '../../core/render/pdf-lib-loader'
import {
  waitIfRenderPaused,
  yieldRenderTask,
} from '../../core/render/render-task'
import { mmToPt } from '../../core/units'
import { trans } from '../../locales/runtime'

/** PDF 解析选项。 */
export interface PdfParseOptions {
  /** 单张图片加载与解码的等待上限（毫秒）。 */
  imageLoadTimeoutMs?: number
  /** 渲染进度回调，按页上报 render 阶段、整体上报 serialize 阶段。 */
  onProgress?: (progress: RenderProgress) => void
  /** 解析告警出口（未注册元素类型、元素渲染失败等）。 */
  onWarning?: (message: string) => void
  /** 外部取消信号；中止后解析以中止原因拒绝。 */
  signal?: AbortSignal
  /** 暂停等待钩子：在分批渲染间调用，返回的 Promise 兑现后继续。 */
  waitIfPaused?: () => Promise<void>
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
   * @param options - 解析选项：图片加载超时、进度、告警、取消与暂停控制。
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
    options.signal?.throwIfAborted()
    const pdfLib = await loadPdfLib()
    options.signal?.throwIfAborted()
    const pdf = await pdfLib.PDFDocument.create()

    for (const [pageIndex, page] of document.pages.entries()) {
      options.signal?.throwIfAborted()
      const pdfPage = pdf.addPage([mmToPt(page.width), mmToPt(page.height)])
      const draw = new PdfDraw(pdf, pdfPage, pdfLib)
      await this.renderPage(draw, page, document, options)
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

  /** 绘制单个页面：先铺页面背景，再按元素绘制。 */
  private async renderPage(
    draw: PdfDraw,
    page: PageNode,
    document: PrintDocument,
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
        await draw.withElementTransform(node, async () => {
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

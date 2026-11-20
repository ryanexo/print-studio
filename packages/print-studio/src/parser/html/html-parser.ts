import type { ElementRegistry } from '@/core/element-registry'
import type { RenderProgress } from '@/core/render/render-task'
/**
 * HTML 解析器：把打印文档转换为可直接用于 window.print() 的完整 HTML。
 *
 * 元素外壳（定位 / 尺寸 / 旋转 / 透明度 / 层级）由解析器统一生成，
 * 内部内容由元素定义的 toHtml 提供；尺寸全部使用 mm / pt 物理单位，
 * 浏览器打印引擎会按真实尺寸输出。
 */
import type { ElementNode, PageNode, PrintDocument } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import { DesignerException } from '@/core/errors'
import { resolvePageBackground } from '@/core/render/color'
import { reportElementFailure } from '@/core/render/element-warning'
import { styleToString } from '@/core/render/html'
import { waitIfRenderPaused, yieldRenderTask } from '@/core/render/render-task'
import { trans } from '@/locales/runtime'

import type { DocumentParser } from '../types'

export interface HtmlParseOptions {
  fontCss?: string
  imageLoadTimeoutMs?: number
  onProgress?: (progress: RenderProgress) => void
  onWarning?: (message: string) => void
  signal?: AbortSignal
  /** 生成的 <title> */
  title?: string
  waitIfPaused?: () => Promise<void>
}

export class HtmlParser implements DocumentParser<string, HtmlParseOptions> {
  readonly id = 'html'

  get label(): string {
    return trans('parser.htmlParser.displayName')
  }
  constructor(private elements: ElementRegistry = elementRegistry) {}

  async parse(
    document: PrintDocument,
    options: HtmlParseOptions = {},
  ): Promise<string> {
    if (document.pages.length === 0) {
      throw new DesignerException(trans('parser.htmlParser.emptyDocument'), {
        code: 'parse.no-pages',
        detail: trans('parser.htmlParser.emptyDocumentDetail'),
      })
    }
    const firstPage = document.pages[0]
    const renderedPages: string[] = []
    const totalPages = document.pages.length
    for (const [index, page] of document.pages.entries()) {
      options.signal?.throwIfAborted()
      renderedPages.push(await this.renderPage(page, document, index, options))
      options.onProgress?.({
        completed: index + 1,
        stage: 'render',
        total: totalPages,
      })
      if (index % 4 === 3) {
        await waitIfRenderPaused(options.waitIfPaused)
        await yieldRenderTask(options.signal)
      }
    }
    await waitIfRenderPaused(options.waitIfPaused)
    options.signal?.throwIfAborted()
    options.onProgress?.({ completed: 0, stage: 'serialize', total: 1 })
    const pagesHtml = renderedPages.join('\n')
    const title = escapeText(options.title ?? document.name)

    const pageRules = document.pages.map((page, index) => {
      return `@page printPage${index} { size: ${round(page.width)}mm ${round(page.height)}mm; margin: 0; }`
    })
    return [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '<meta charset="UTF-8" />',
      `<title>${title}</title>`,
      '<style>',
      (options.fontCss ?? '').replaceAll('<', '\\3c '),
      `@page { size: ${round(firstPage.width)}mm ${round(firstPage.height)}mm; margin: 0; }`,
      ...pageRules,
      '*, *::before, *::after { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
      'html, body { margin: 0; padding: 0; background: #ffffff; }',
      '.print-page { position: relative; overflow: hidden; break-after: page; page-break-after: always; }',
      '.print-page:last-child { break-after: auto; page-break-after: auto; }',
      '@media screen {',
      '  body { background: #525659; padding: 24px 0; }',
      '  .print-page { margin: 0 auto 24px; box-shadow: 0 2px 14px rgba(0, 0, 0, 0.45); }',
      '}',
      '</style>',
      '</head>',
      '<body>',
      pagesHtml,
      '</body>',
      '</html>',
    ].join('\n')
  }

  private renderElement(
    node: ElementNode,
    index: number,
    page: PageNode,
    document: PrintDocument,
    onWarning?: (message: string) => void,
  ): string {
    const definition = this.elements.get(node.type)
    if (!node.visible) {
      return ''
    }
    if (!definition) {
      throw new Error(
        trans('core.documentModel.unregisteredElementType', {
          elementType: node.type,
        }),
      )
    }
    const inner = definition.toHtml({
      document,
      node,
      onWarning,
      page,
      props: node.props,
    })
    const shellStyle: Record<string, string> = {
      height: `${Math.ceil(node.height * 1000) / 1000}mm`,
      left: `${round(node.x)}mm`,
      position: 'absolute',
      top: `${round(node.y)}mm`,
      width: `${round(node.width)}mm`,
      zIndex: String(index + 1),
    }
    if (node.rotation) {
      shellStyle.transform = `rotate(${round(node.rotation)}deg)`
    }
    if (node.opacity < 1) {
      shellStyle.opacity = String(node.opacity)
    }
    return `<div style="${styleToString(shellStyle)}">${inner}</div>`
  }

  private async renderPage(
    page: PageNode,
    document: PrintDocument,
    pageIndex: number,
    options: HtmlParseOptions,
  ): Promise<string> {
    const renderedElements: string[] = []
    for (const [index, node] of page.elements.entries()) {
      options.signal?.throwIfAborted()
      try {
        const html = this.renderElement(
          node,
          index,
          page,
          document,
          options.onWarning,
        )
        if (html !== '') {
          renderedElements.push(html)
        }
      } catch (error) {
        options.signal?.throwIfAborted()
        reportElementFailure(node, error, options.onWarning)
      }
      if (index % 16 === 15) {
        await yieldRenderTask(options.signal)
        await waitIfRenderPaused(options.waitIfPaused)
      }
    }
    const elementsHtml = renderedElements.join('\n')
    return [
      `<section class="print-page" style="page:printPage${pageIndex};width:${round(page.width)}mm;height:${round(page.height)}mm;background:${resolvePageBackground(page.background)}">`,
      elementsHtml,
      '</section>',
    ].join('\n')
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function escapeText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

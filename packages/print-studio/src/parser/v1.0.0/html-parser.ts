import type { ElementRegistry } from '../../core/element-registry'
import type { RenderProgress } from '../../core/render/render-task'
/**
 * HTML 解析器：把打印文档转换为可直接用于 window.print() 的完整 HTML。
 *
 * 元素外壳（定位 / 尺寸 / 旋转 / 透明度 / 层级）由解析器统一生成，
 * 内部内容由元素定义的 toHtml 提供；尺寸全部使用 mm / pt 物理单位，
 * 浏览器打印引擎会按真实尺寸输出。
 */
import type { ElementNode, PageNode, PrintDocument } from '../../core/types'
import type { PagedPreview } from '../preview-document'
import type { DocumentParser } from '../types'

import { elementRegistry } from '../../core/element-registry'
import { DesignerException } from '../../core/errors'
import { resolvePageBackground } from '../../core/render/color'
import { reportElementFailure } from '../../core/render/element-warning'
import { styleToString } from '../../core/render/html'
import {
  waitIfRenderPaused,
  yieldRenderTask,
} from '../../core/render/render-task'
import { trans } from '../../locales/runtime'

/** HTML 解析选项。 */
export interface HtmlParseOptions {
  /** 注入 `<head>` 的字体 CSS（如 `prepareFonts` 返回的内嵌 `@font-face`）。 */
  fontCss?: string
  /** 单张图片加载与解码的等待上限（毫秒）。 */
  imageLoadTimeoutMs?: number
  /** 渲染进度回调，按页上报 render 阶段、整体上报 serialize 阶段。 */
  onProgress?: (progress: RenderProgress) => void
  /** 解析告警出口（未注册元素类型、元素渲染失败等）。 */
  onWarning?: (message: string) => void
  /** 外部取消信号；中止后解析以中止原因拒绝。 */
  signal?: AbortSignal
  /** 生成的 <title> */
  title?: string
  /** 暂停等待钩子：在分批渲染间调用，返回的 Promise 兑现后继续。 */
  waitIfPaused?: () => Promise<void>
}

/**
 * HTML 解析器：把打印文档转换为可直接用于 `window.print()` 的完整 HTML 字符串。
 *
 * 每个页面输出为按 `@page` 规则设定物理尺寸的页面区块，
 * 屏幕预览与打印共用同一份输出。空文档抛领域异常（code `parse.no-pages`）。
 */
export class HtmlParser implements DocumentParser<string, HtmlParseOptions> {
  readonly id = 'html'

  get label(): string {
    return trans('parser.htmlParser.displayName')
  }
  constructor(private elements: ElementRegistry = elementRegistry) {}

  /**
   * 将文档逐页转换为完整 HTML 文本。
   *
   * @param document - 待解析的打印文档。
   * @param options - 解析选项：字体 CSS、进度、告警、取消与暂停控制。
   * @returns 完整 HTML 文本。
   * @throws DesignerException 文档无页面时抛出（code `parse.no-pages`）。
   */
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
    return this.serialize(document, options, renderedPages.join('\n'))
  }

  /** 仅准备页面索引与样式；屏外页面不生成 HTML。 */
  preparePreview(
    document: PrintDocument,
    options: HtmlParseOptions,
  ): PagedPreview {
    const { onWarning } = options
    const lifetime = new AbortController()
    const renderScreenPage = (page: PageNode, index: number) =>
      this.renderPage(page, document, index, {
        onWarning(message) {
          if (!reported.has(message)) {
            reported.add(message)
            onWarning?.(message)
          }
        },
        signal: lifetime.signal,
      })
    const common = { fontCss: options.fontCss, onWarning, title: options.title }
    const cache = new Map<number, Promise<string>>()
    const reported = new Set<string>()
    return {
      dispose() {
        lifetime.abort()
        cache.clear()
      },
      frameHtml: (body, extraStyle) =>
        this.serialize(document, common, body, { extraStyle }),
      pages: document.pages.map(({ height, width }) => {
        return { height: round(height), width: round(width) }
      }),
      async renderPage(index, signal) {
        signal?.throwIfAborted()
        lifetime.signal.throwIfAborted()
        const page = document.pages[index]
        if (!page) {
          throw new RangeError(`Invalid preview page: ${index}`)
        }
        let ready = cache.get(index)
        if (!ready) {
          // 共享窗口和缩略图的同一页任务；单个请求取消不会使另一消费者失败。
          ready = renderScreenPage(page, index).catch((error: unknown) => {
            if (cache.get(index) === ready) {
              cache.delete(index)
            }
            throw error
          })
          cache.set(index, ready)
          if (cache.size > 20) {
            const oldest = cache.keys().next().value
            if (oldest !== undefined) {
              cache.delete(oldest)
            }
          }
        } else {
          cache.delete(index)
          cache.set(index, ready)
        }
        const html = await ready
        signal?.throwIfAborted()
        lifetime.signal.throwIfAborted()
        return html
      },
      toHTML: (signal) =>
        this.parse(document, {
          ...common,
          signal: signal
            ? AbortSignal.any([signal, lifetime.signal])
            : lifetime.signal,
        }),
    }
  }

  /** 渲染单个元素：由元素定义提供内部内容，解析器生成定位、尺寸与旋转等外壳样式。 */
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

  /** 渲染单个页面；元素分批渲染，期间让出主线程并响应暂停。 */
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
      `<section data-print-page style="page:printPage${pageIndex};width:${round(page.width)}mm;height:${round(page.height)}mm;background:${resolvePageBackground(page.background)}">`,
      elementsHtml,
      '</section>',
    ].join('\n')
  }

  private serialize(
    document: PrintDocument,
    options: HtmlParseOptions,
    pagesHtml: string,
    screen?: { extraStyle?: string },
  ): string {
    const firstPage = document.pages[0]
    const title = escapeText(options.title ?? document.name)

    const pageRules = screen
      ? []
      : document.pages.map((page, index) => {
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
      '[data-print-page] { position: relative; overflow: hidden; break-after: page; page-break-after: always; }',
      '[data-print-page]:last-child { break-after: auto; page-break-after: auto; }',
      '@media screen and (resolution: 1dppx) {',
      '  :root:not([data-preview-scaled]) { --print-vector-display: none; --print-pixel-display: inline; }',
      '}',
      '@media screen {',
      '  body { background: #525659; padding: 24px 0; }',
      '  [data-print-page] { margin: 0 auto 24px; box-shadow: 0 2px 14px rgba(0, 0, 0, 0.45); }',
      '}',
      screen?.extraStyle ?? '',
      '</style>',
      '</head>',
      '<body>',
      pagesHtml,
      '</body>',
      '</html>',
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

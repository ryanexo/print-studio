import type { PrintDocument } from '../core/types'
import type { HtmlResult, PdfResult } from '../designer-types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '../parser'
import type {
  BrowserOutputOptions,
  createBrowserOutput,
} from './browser-output'

import { runResourceTask } from '../core/render/resource-task'

/** 文档渲染能力的最小契约：按渲染配置输出 HTML / PDF，通常由渲染运行时实现。 */
interface DocumentRendering {
  html(
    document: PrintDocument,
    input?: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<HtmlResult>
  pdf(
    document: PrintDocument,
    input?: Record<string, unknown>,
    options?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<PdfResult>
}

/**
 * 创建文档输出编排：组合渲染能力与浏览器输出，提供四个输出动作。
 *
 * - `toHTML` / `toPDF`：直接透传渲染能力。
 * - `preview` / `print`：先渲染 HTML 再走浏览器输出，合并渲染告警与帧内加载告警。
 *
 * @param rendering - 渲染能力实现（HTML / PDF 输出）。
 * @param browser - 浏览器输出运行时；缺省环境下预览与打印抛错。
 * @param ensureActive - 输出前的存活检查钩子，实例已释放时抛错。
 */
export function createDocumentOutput(
  rendering: DocumentRendering,
  browser: ReturnType<typeof createBrowserOutput> | undefined,
  ensureActive: () => void,
) {
  /** 渲染 HTML 并做存活检查，返回浏览器输出运行时与渲染结果；浏览器输出不可用时抛错。 */
  async function renderBrowserOutput(
    document: PrintDocument,
    input?: Record<string, unknown>,
    options?: BrowserOutputOptions,
  ) {
    if (!browser) {
      throw new Error('Browser output is unavailable in this editor context')
    }
    const result = await rendering.html(document, input, undefined, {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
    })
    ensureActive()
    return { browser, result }
  }

  return {
    async preview(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: BrowserOutputOptions,
    ) {
      return runResourceTask(async (signal) => {
        const execution = { ...options, signal }
        const { browser, result } = await renderBrowserOutput(
          document,
          input,
          execution,
        )
        const handle = await browser.preview(result.html, execution)
        return { ...handle, warnings: [...result.warnings, ...handle.warnings] }
      }, options)
    },
    async print(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: BrowserOutputOptions,
    ) {
      return runResourceTask(async (signal) => {
        const execution = { ...options, signal }
        const { browser, result } = await renderBrowserOutput(
          document,
          input,
          execution,
        )
        const warnings = await browser.print(result.html, execution)
        return { warnings: [...result.warnings, ...warnings] }
      }, options)
    },
    toHTML: rendering.html,
    toPDF: rendering.pdf,
  }
}

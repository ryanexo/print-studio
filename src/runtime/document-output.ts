import type { PrintDocument } from '@/core/types'
import type { HtmlResult, PdfResult } from '@/designer-types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'

import { runResourceTask } from '@/core/render/resource-task'

import type {
  BrowserOutputOptions,
  createBrowserOutput,
} from './browser-output'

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

export function createDocumentOutput(
  rendering: DocumentRendering,
  browser: ReturnType<typeof createBrowserOutput> | undefined,
  ensureActive: () => void,
) {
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

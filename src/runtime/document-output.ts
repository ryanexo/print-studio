import type { PrintDocument } from '@/core/types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'
import type { HtmlResult, PdfResult } from '@/studio-types'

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
      const { browser, result } = await renderBrowserOutput(
        document,
        input,
        options,
      )
      const handle = await browser.preview(result.html, options)
      return { ...handle, warnings: [...result.warnings, ...handle.warnings] }
    },
    async print(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: BrowserOutputOptions,
    ) {
      const { browser, result } = await renderBrowserOutput(
        document,
        input,
        options,
      )
      const warnings = await browser.print(result.html, options)
      return { warnings: [...result.warnings, ...warnings] }
    },
    toHTML: rendering.html,
    toPDF: rendering.pdf,
  }
}

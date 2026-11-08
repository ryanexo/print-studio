import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'
import type { BrowserOutputOptions } from '@/runtime/browser-output'
import type { createDocumentOutput } from '@/runtime/document-output'
import type { HtmlResult, PdfResult } from '@/studio-types'

import type { FacadeAccess } from './entities'

export function createOutputFacade(access: FacadeAccess) {
  function toHTML(
    input?: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.command<Promise<HtmlResult>>(
      'output.html',
      input,
      options,
      execution,
    )
  }

  function toPDF(
    input?: Record<string, unknown>,
    options?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.command<Promise<PdfResult>>(
      'output.pdf',
      input,
      options,
      execution,
    )
  }

  return {
    export: {
      html: toHTML,
      json: () => access.command<string>('output.json'),
      pdf: toPDF,
    },
    preview: (
      input?: Record<string, unknown>,
      options?: BrowserOutputOptions,
    ) =>
      access.command<
        ReturnType<ReturnType<typeof createDocumentOutput>['preview']>
      >('output.preview', input, options),
    print: (input?: Record<string, unknown>, options?: BrowserOutputOptions) =>
      access.command<
        ReturnType<ReturnType<typeof createDocumentOutput>['print']>
      >('output.print', input, options),
    toHTML,
    toPDF,
  }
}

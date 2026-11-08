import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'
import type { BrowserOutputOptions } from '@/runtime/browser-output'

import { buildSampleInput } from '@/core/data-source'
import { createDocumentOutput } from '@/runtime/document-output'

import type { EditorContext } from '../context/editor-context'
import type { FacadeAccess } from './entities'

export function createOutputFacade(access: FacadeAccess, ctx: EditorContext) {
  const output = createDocumentOutput(
    access.store().rendering,
    ctx.output,
    () => {
      access.store()
    },
  )

  function toHTML(
    input?: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.run('html', () => {
      const store = access.store()
      return output.toHTML(
        store.document.data,
        input ?? buildSampleInput(store.document.data),
        options,
        execution,
      )
    })
  }

  function toPDF(
    input?: Record<string, unknown>,
    options?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.run('pdf', () => {
      const store = access.store()
      return output.toPDF(
        store.document.data,
        input ?? buildSampleInput(store.document.data),
        options,
        execution,
      )
    })
  }

  return {
    export: {
      html: toHTML,
      json: () =>
        access.run('export.json', () =>
          JSON.stringify(access.store().document.getDocument(), null, 2),
        ),
      pdf: toPDF,
    },
    preview: (
      input?: Record<string, unknown>,
      options?: BrowserOutputOptions,
    ) =>
      access.run('preview', () => {
        const document = access.store().document.data
        return output.preview(
          document,
          input ?? buildSampleInput(document),
          options,
        )
      }),
    print: (input?: Record<string, unknown>, options?: BrowserOutputOptions) =>
      access.run('print', () => {
        const document = access.store().document.data
        return output.print(
          document,
          input ?? buildSampleInput(document),
          options,
        )
      }),
    toHTML,
    toPDF,
  }
}

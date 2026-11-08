import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'
import type {
  BrowserOutputOptions,
  PreviewHandle,
} from '@/runtime/browser-output'

import { buildSampleInput } from '@/core/data-source'

import type { EditorContext } from '../context/editor-context'
import type { FacadeAccess } from './entities'

import { useDocumentActions } from '../services/document-actions'

export function createOutputFacade(access: FacadeAccess, ctx: EditorContext) {
  const actions = useDocumentActions(ctx)

  function toHTML(
    input?: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.run('html', () => {
      const store = access.store()
      return store.rendering.html(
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
      return store.rendering.pdf(
        store.document.data,
        input ?? buildSampleInput(store.document.data),
        options,
        execution,
      )
    })
  }

  function browserOutput(
    kind: 'preview',
    input?: Record<string, unknown>,
    options?: BrowserOutputOptions,
  ): Promise<PreviewHandle>
  function browserOutput(
    kind: 'print',
    input?: Record<string, unknown>,
    options?: BrowserOutputOptions,
  ): Promise<{ warnings: string[] }>
  function browserOutput(
    kind: 'preview' | 'print',
    input?: Record<string, unknown>,
    options?: BrowserOutputOptions,
  ) {
    return access.run(kind, async () => {
      const output = ctx.output
      if (!output) {
        throw new Error('Browser output is unavailable in this editor context')
      }
      const store = access.store()
      const result = await store.rendering.html(
        store.document.data,
        input ?? buildSampleInput(store.document.data),
        undefined,
        { signal: options?.signal },
      )
      access.store()
      if (kind === 'preview') {
        const handle = await output.preview(result.html, options)
        return { ...handle, warnings: [...result.warnings, ...handle.warnings] }
      }
      const warnings = await output.print(result.html, options)
      return { warnings: [...result.warnings, ...warnings] }
    })
  }

  return {
    export: {
      html: (input?: Record<string, unknown>) =>
        access.run('export.html', () => actions.exportHtml(input)),
      json: () =>
        access.run('export.json', () =>
          JSON.stringify(access.store().document.getDocument(), null, 2),
        ),
      pdf: (input?: Record<string, unknown>) =>
        access.run('export.pdf', () => actions.exportPdf(input)),
    },
    preview: (
      input?: Record<string, unknown>,
      options?: BrowserOutputOptions,
    ) => browserOutput('preview', input, options),
    print: (input?: Record<string, unknown>, options?: BrowserOutputOptions) =>
      browserOutput('print', input, options),
    toHTML,
    toPDF,
  }
}

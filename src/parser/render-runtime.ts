import type { RuntimeConfig } from '@/core/runtime-config'
import type { PrintDocument } from '@/core/types'

import { createRuntimeConfig } from '@/core/runtime-config'
import { trans } from '@/locales/runtime'

import type { HtmlParseOptions } from './html/html-parser'
import type { PdfParseOptions } from './pdf/pdf-parser'
import type { RenderWorkerFactory } from './worker-client'

import { prepareDocument } from './prepare-document'
import { builtinHtmlParser, builtinPdfParser, parserRegistry } from './registry'
import { getWorkerCapabilities } from './worker-capabilities'
import { RenderWorkerClient } from './worker-client'

export interface RenderExecutionOptions {
  signal?: AbortSignal
}

export interface RenderExecution {
  backend: 'hybrid' | 'main' | 'worker'
  durationMs: number
  reason?: 'custom-parser' | 'disabled' | 'element-capability' | 'unavailable'
}

export interface RenderRuntimeOptions {
  config?: () => RuntimeConfig['rendering']
  createWorker?: RenderWorkerFactory
  snapshot?: <Value>(value: Value) => Value
}

export function createRenderRuntime(options: RenderRuntimeOptions = {}) {
  const worker = new RenderWorkerClient(options.createWorker)
  const snapshot = options.snapshot ?? structuredClone

  function resolveExecutionPlan(
    format: 'html' | 'pdf',
    document: PrintDocument,
    hasInput: boolean,
    config: RuntimeConfig['rendering'],
    isBuiltinParser: boolean,
  ): Omit<RenderExecution, 'durationMs'> {
    if (!config.worker) {
      return { backend: 'main', reason: 'disabled' }
    }

    if (typeof Worker === 'undefined' && !options.createWorker) {
      return { backend: 'main', reason: 'unavailable' }
    }

    if (!isBuiltinParser) {
      return { backend: 'main', reason: 'custom-parser' }
    }

    const capabilities = getWorkerCapabilities(document, hasInput)
    if (!capabilities.expand) {
      return { backend: 'main', reason: 'element-capability' }
    }

    return {
      backend: format === 'html' && capabilities.html ? 'worker' : 'hybrid',
    }
  }

  async function execute(
    format: 'html' | 'pdf',
    document: PrintDocument,
    input: Record<string, unknown> | undefined,
    parseOptions: HtmlParseOptions | PdfParseOptions | undefined,
    execution: RenderExecutionOptions,
  ) {
    execution.signal?.throwIfAborted()
    const started = performance.now()
    const config = options.config?.() ?? createRuntimeConfig().rendering
    const parser = parserRegistry.get<Blob | string, typeof parseOptions>(
      format,
    )
    if (!parser) {
      const key =
        format === 'html'
          ? 'parser.index.htmlParserNotRegistered'
          : 'parser.index.pdfParserNotRegistered'
      throw new Error(trans(key))
    }

    const resultExecution: RenderExecution = {
      ...resolveExecutionPlan(
        format,
        document,
        input !== undefined,
        config,
        parser === (format === 'html' ? builtinHtmlParser : builtinPdfParser),
      ),
      durationMs: 0,
    }
    let prepared
    let output: Blob | string | undefined
    let warnings: string[] = []

    if (resultExecution.backend !== 'main') {
      const kind = resultExecution.backend === 'worker' ? 'html' : 'prepare'
      const result = await worker.execute(
        {
          document,
          input,
          kind,
          options:
            kind === 'html'
              ? (parseOptions as HtmlParseOptions | undefined)
              : undefined,
        },
        config.workerTimeoutMs,
        snapshot,
        execution.signal,
      )
      execution.signal?.throwIfAborted()

      if (result.kind === 'html') {
        output = result.html
        warnings = result.warnings
      } else {
        prepared = result
      }
    }

    if (output === undefined) {
      prepared ??= prepareDocument(document, input)
      execution.signal?.throwIfAborted()
      output = await parser.parse(prepared.document, parseOptions)
      warnings = prepared.warnings
    }

    execution.signal?.throwIfAborted()
    resultExecution.durationMs = performance.now() - started
    return { execution: resultExecution, output, warnings }
  }

  async function html(
    document: PrintDocument,
    input?: Record<string, unknown>,
    parseOptions?: HtmlParseOptions,
    execution: RenderExecutionOptions = {},
  ) {
    const result = await execute(
      'html',
      document,
      input,
      parseOptions,
      execution,
    )
    if (typeof result.output !== 'string') {
      throw new Error('HTML parser must return a string')
    }

    return {
      execution: result.execution,
      html: result.output,
      warnings: result.warnings,
    }
  }

  async function pdf(
    document: PrintDocument,
    input?: Record<string, unknown>,
    parseOptions?: PdfParseOptions,
    execution: RenderExecutionOptions = {},
  ) {
    const result = await execute(
      'pdf',
      document,
      input,
      parseOptions,
      execution,
    )
    if (!(result.output instanceof Blob)) {
      throw new Error('PDF parser must return a Blob')
    }

    return {
      blob: result.output,
      execution: result.execution,
      warnings: result.warnings,
    }
  }

  return { dispose: () => worker.dispose(), html, pdf }
}

export type RenderRuntime = ReturnType<typeof createRenderRuntime>

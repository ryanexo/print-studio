import type { ElementRegistry } from '@/core/element-registry'
import type { RenderProgress } from '@/core/render/render-task'
import type { ResourceExecutionOptions } from '@/core/render/resource-task'
import type { RuntimeConfig } from '@/core/runtime-config'
import type { PrintDocument } from '@/core/types'

import { DesignerException } from '@/core/errors'
import {
  INITIAL_PARSER_VERSION,
  resolveParserVersion,
} from '@/core/parser-version'
import { runResourceTask } from '@/core/render/resource-task'
import { createRuntimeConfig } from '@/core/runtime-config'
import { createBuiltinElementRegistry } from '@/elements'
import { trans } from '@/locales/runtime'

import type { HtmlParseOptions } from './html/html-parser'
import type { PdfParseOptions } from './pdf/pdf-parser'
import type { DocumentParser } from './types'
import type { RenderWorkerFactory } from './worker/worker-client'

import { HtmlParser } from './html/html-parser'
import { normalizeDocument } from './normalize-document'
import { PdfParser } from './pdf/pdf-parser'
import { prepareDocument } from './prepare-document'
import { prepareResources } from './prepare-resources'
import { ParserRegistry } from './types'
import { getWorkerCapabilities } from './worker/worker-capabilities'
import { RenderWorkerClient } from './worker/worker-client'

export interface RenderExecutionOptions extends ResourceExecutionOptions {
  onProgress?: (progress: RenderProgress) => void
  waitIfPaused?: () => Promise<void>
}

export interface RenderExecution {
  backend: 'hybrid' | 'main' | 'worker'
  durationMs: number
  reason?: 'custom-parser' | 'disabled' | 'element-capability' | 'unavailable'
}

export interface RenderRuntimeOptions {
  config?: () => RuntimeConfig['rendering']
  createWorker?: RenderWorkerFactory
  elements?: ElementRegistry
  parsers?: ParserRegistry
  snapshot?: <Value>(value: Value) => Value
}

/** 判定解析器是否为内置实现：仅内置实现可分发到 worker / hybrid 后端 */
function isBuiltinParser(
  format: 'html' | 'pdf',
  parser: DocumentParser<
    Blob | string,
    HtmlParseOptions | PdfParseOptions | undefined
  >,
): boolean {
  return (
    (format === 'html' &&
      parser instanceof HtmlParser &&
      parser.parse === HtmlParser.prototype.parse) ||
    (format === 'pdf' &&
      parser instanceof PdfParser &&
      parser.parse === PdfParser.prototype.parse)
  )
}

export function createRenderRuntime(options: RenderRuntimeOptions = {}) {
  const elements = options.elements ?? createBuiltinElementRegistry()
  const parsers =
    options.parsers ??
    (() => {
      const registry = new ParserRegistry()
      registry.register(new HtmlParser(elements))
      registry.register(new PdfParser(elements))
      return registry
    })()
  const worker = new RenderWorkerClient(options.createWorker)
  const snapshot = options.snapshot ?? structuredClone
  const pending = new Set<AbortController>()
  let generation = 0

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

    const capabilities = getWorkerCapabilities(document, hasInput, elements)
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
    const startedGeneration = generation
    execution.signal?.throwIfAborted()
    const started = performance.now()
    execution.onProgress?.({ completed: 0, stage: 'prepare', total: 1 })
    const config = options.config?.() ?? createRuntimeConfig().rendering
    const effectiveParseOptions = {
      ...parseOptions,
      imageLoadTimeoutMs:
        parseOptions?.imageLoadTimeoutMs ?? config.imageLoadTimeoutMs,
    }
    const parserVersion = resolveParserVersion(document.parserVersion)
    const parser = parsers.get<Blob | string, typeof parseOptions>(
      format,
      parserVersion,
    )
    if (!parser) {
      if (parserVersion !== INITIAL_PARSER_VERSION) {
        throw new Error(
          `Unsupported ${format} parser version: ${parserVersion}`,
        )
      }
      const key =
        format === 'html'
          ? 'parser.index.htmlParserNotRegistered'
          : 'parser.index.pdfParserNotRegistered'
      throw new Error(trans(key))
    }

    if (parserVersion !== INITIAL_PARSER_VERSION) {
      if (!parser.render) {
        throw new Error(
          `Parser version ${parserVersion} has no render implementation`,
        )
      }
      const result = await parser.render(document, {
        input,
        onProgress: execution.onProgress,
        options: effectiveParseOptions,
        signal: execution.signal,
        waitIfPaused: execution.waitIfPaused,
      })
      execution.signal?.throwIfAborted()
      if (generation !== startedGeneration) {
        throw new DOMException('Render runtime was disposed', 'AbortError')
      }
      return {
        execution: {
          backend: 'main' as const,
          durationMs: performance.now() - started,
          reason: 'custom-parser' as const,
        },
        output: result.output,
        warnings: result.warnings,
      }
    }

    const resultExecution: RenderExecution = {
      ...resolveExecutionPlan(
        format,
        document,
        input !== undefined,
        config,
        parserVersion === INITIAL_PARSER_VERSION &&
          isBuiltinParser(format, parser),
      ),
      durationMs: 0,
    }
    let prepared
    let output: Blob | string | undefined
    let warnings: string[] = []

    if (resultExecution.backend !== 'main') {
      const kind = resultExecution.backend === 'worker' ? 'html' : 'prepare'
      const workerOptions = {
        ...effectiveParseOptions,
        onProgress: undefined,
        onWarning: undefined,
        signal: undefined,
        waitIfPaused: undefined,
      }
      const result = await worker.execute(
        {
          document,
          input,
          kind,
          options:
            kind === 'html'
              ? (workerOptions as HtmlParseOptions | undefined)
              : undefined,
        },
        config.workerTimeoutMs,
        snapshot,
        execution.signal,
        execution,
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
      prepared ??= prepareDocument(document, input, elements)
      execution.signal?.throwIfAborted()
      warnings = [...prepared.warnings]
      output = await parser.parse(prepared.document, {
        ...effectiveParseOptions,
        onProgress: execution.onProgress,
        onWarning(message: string) {
          warnings.push(message)
          parseOptions?.onWarning?.(message)
        },
        signal: execution.signal,
        waitIfPaused: execution.waitIfPaused,
      })
    }

    execution.signal?.throwIfAborted()
    if (generation !== startedGeneration) {
      throw new DOMException('Render runtime was disposed', 'AbortError')
    }
    resultExecution.durationMs = performance.now() - started
    return { execution: resultExecution, output, warnings }
  }

  async function html(
    document: PrintDocument,
    input?: Record<string, unknown>,
    parseOptions?: HtmlParseOptions,
    execution: RenderExecutionOptions = {},
  ) {
    const result = await runExecution(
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
    const result = await runExecution(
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

  function dispose(): void {
    generation += 1
    for (const controller of pending) {
      controller.abort(
        new DesignerException(trans('parser.worker.cancelled'), {
          code: 'render.cancelled',
        }),
      )
    }
    worker.dispose()
  }

  async function runExecution(
    format: 'html' | 'pdf',
    document: PrintDocument,
    input: Record<string, unknown> | undefined,
    parseOptions: HtmlParseOptions | PdfParseOptions | undefined,
    execution: RenderExecutionOptions,
  ) {
    const controller = new AbortController()
    const abort = () => controller.abort(execution.signal?.reason)
    execution.signal?.throwIfAborted()
    execution.signal?.addEventListener('abort', abort, { once: true })
    pending.add(controller)
    try {
      const config = options.config?.() ?? createRuntimeConfig().rendering
      const resourceWarnings: string[] = []
      const normalizedDocument = normalizeDocument(
        document,
        elements,
        (message) => resourceWarnings.push(message),
      )
      execution.onProgress?.({ completed: 0, stage: 'resources', total: 1 })
      const fonts = await runResourceTask(
        async (signal) => {
          return await prepareResources(
            normalizedDocument,
            input,
            elements,
            config.fonts,
            signal,
            (message) => resourceWarnings.push(message),
          )
        },
        { ...execution, signal: controller.signal },
      )
      try {
        await execution.waitIfPaused?.()
        controller.signal.throwIfAborted()
        const result = await execute(
          format,
          normalizedDocument,
          input,
          fonts ? { ...parseOptions, fontCss: fonts.css } : parseOptions,
          { ...execution, signal: controller.signal },
        )
        await execution.waitIfPaused?.()
        controller.signal.throwIfAborted()
        result.warnings = [
          ...new Set([...resourceWarnings, ...result.warnings]),
        ]
        return result
      } finally {
        fonts?.dispose()
      }
    } finally {
      pending.delete(controller)
      execution.signal?.removeEventListener('abort', abort)
    }
  }

  return { dispose, html, pdf }
}

export type RenderRuntime = ReturnType<typeof createRenderRuntime>

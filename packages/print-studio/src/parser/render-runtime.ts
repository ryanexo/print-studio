import type { ElementRegistry } from '../core/element-registry'
import type { RenderProgress } from '../core/render/render-task'
import type { ResourceExecutionOptions } from '../core/render/resource-task'
import type { RuntimeConfig } from '../core/runtime-config'
import type { PrintDocument } from '../core/types'
import type { HtmlParseOptions } from './html/html-parser'
import type { PdfParseOptions } from './pdf/pdf-parser'
import type { DocumentParser } from './types'
import type { RenderWorkerFactory } from './worker/worker-client'

import { DesignerException } from '../core/errors'
import {
  INITIAL_PARSER_VERSION,
  resolveParserVersion,
} from '../core/parser-version'
import { runResourceTask } from '../core/render/resource-task'
import { createRuntimeConfig } from '../core/runtime-config'
import { createBuiltinElementRegistry } from '../elements'
import { trans } from '../locales/runtime'
import { HtmlParser } from './html/html-parser'
import { normalizeDocument } from './normalize-document'
import { PdfParser } from './pdf/pdf-parser'
import { prepareDocument } from './prepare-document'
import { prepareResources } from './prepare-resources'
import { ParserRegistry } from './types'
import { getWorkerCapabilities } from './worker/worker-capabilities'
import { RenderWorkerClient } from './worker/worker-client'

/** 渲染执行选项：在资源任务选项（取消信号、超时）基础上增加进度与暂停控制。 */
export interface RenderExecutionOptions extends ResourceExecutionOptions {
  /** 渲染进度回调，按阶段（prepare / resources / render / serialize）上报。 */
  onProgress?: (progress: RenderProgress) => void
  /** 暂停等待钩子：在阶段间调用，返回的 Promise 兑现后继续渲染。 */
  waitIfPaused?: () => Promise<void>
}

/** 一次渲染的执行信息：使用的后端、耗时与后端选择原因。 */
export interface RenderExecution {
  /** 实际执行后端：`worker` 全程在 worker、`hybrid` worker 准备主线程解析、`main` 全程主线程。 */
  backend: 'hybrid' | 'main' | 'worker'
  /** 渲染总耗时（毫秒）。 */
  durationMs: number
  /** 回退主线程后端的原因；全程 worker 时缺省。 */
  reason?: 'custom-parser' | 'disabled' | 'element-capability' | 'unavailable'
}

/** 创建渲染运行时的选项；缺省字段由内置实现补全。 */
export interface RenderRuntimeOptions {
  /** 读取渲染配置（字体、超时、worker 开关）的钩子；缺省使用默认配置。 */
  config?: () => RuntimeConfig['rendering']
  /** 渲染 worker 工厂，便于测试注入；缺省按模块路径创建模块 worker。 */
  createWorker?: RenderWorkerFactory
  /** 元素注册表；缺省为内置元素注册表。 */
  elements?: ElementRegistry
  /** 解析器注册表；缺省为注册了内置 HTML / PDF 解析器的新注册表。 */
  parsers?: ParserRegistry
  /** 跨 worker 传参前的深拷贝钩子；缺省为 `structuredClone`。 */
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

/**
 * 创建渲染运行时：编排「归一化 → 资源收集 → 数据展开与解析」的完整渲染流程，
 * 并按配置与文档能力在 worker / hybrid / main 后端间选择执行方式。
 *
 * 运行时持有 worker 连接，用完调用 `dispose()` 释放。
 *
 * @example
 * ```ts
 * const runtime = createRenderRuntime()
 * try {
 *   const { html, warnings } = await runtime.html(template, input)
 * } finally {
 *   runtime.dispose()
 * }
 * ```
 */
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

  /** 决定本次渲染的执行后端：配置开关、环境能力、解析器与元素能力依次判定。 */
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

  /** 渲染 HTML 输出：执行完整流程并返回 HTML 文本、执行信息与告警。 */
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

  /** 渲染 PDF 输出：执行完整流程并返回 PDF Blob、执行信息与告警。 */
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

  /** 终止运行时：中止所有进行中的渲染并以取消异常拒绝，随后释放 worker。 */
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

  /** 单次渲染的完整生命周期：归一化文档 → 收集资源 → 等待暂停 → 执行渲染，并统一取消与告警去重。 */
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

/** 渲染运行时：{@link createRenderRuntime} 的返回值，提供 `html` / `pdf` / `dispose`。 */
export type RenderRuntime = ReturnType<typeof createRenderRuntime>

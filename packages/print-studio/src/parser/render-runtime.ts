import type { ElementRegistry } from '../core/element-registry'
import type { RenderProgress } from '../core/render/render-task'
import type { ResourceExecutionOptions } from '../core/render/resource-task'
import type { RuntimeConfig } from '../core/runtime-config'
import type { PrintDocument } from '../core/types'
import type { PagedPreview, PreviewContent } from './preview-document'
import type { ParserRegistry } from './types'
import type { HtmlParseOptions } from './v1.0.0/html-parser'
import type { PdfParseOptions } from './v1.0.0/pdf-parser'

import { DesignerException } from '../core/errors'
import {
  INITIAL_PARSER_VERSION,
  resolveParserVersion,
} from '../core/parser-version'
import { runResourceTask } from '../core/render/resource-task'
import { createRuntimeConfig } from '../core/runtime-config'
import { createBuiltinElementRegistry } from '../elements'
import { trans } from '../locales/runtime'
import { normalizeDocument } from './normalize-document'
import { prepareResources } from './prepare-resources'
import { createBuiltinParserRegistry } from './registry'
import {
  prepareDocument,
  prepareDocumentForPreview,
} from './v1.0.0/prepare-document'

/** 渲染执行选项：在资源任务选项（取消信号、超时）基础上增加进度与暂停控制。 */
export interface RenderExecutionOptions extends ResourceExecutionOptions {
  /** 渲染进度回调，按阶段（prepare / resources / render / serialize）上报。 */
  onProgress?: (progress: RenderProgress) => void
  /** 接收解析器按条报告的告警，包括预览就绪后在按需页面中发现的告警。 */
  onWarning?: (message: string) => void
  /** 暂停等待钩子：在阶段间调用，返回的 Promise 兑现后继续渲染。 */
  waitIfPaused?: () => Promise<void>
}

/** 一次渲染的执行信息。 */
export interface RenderExecution {
  /** 数据展开与解析耗时（毫秒），不含文档归一化与资源准备。 */
  durationMs: number
}

/** 创建渲染运行时的选项；缺省字段由内置实现补全。 */
export interface RenderRuntimeOptions {
  /** 读取渲染配置（字体、图片加载超时）的钩子；缺省使用默认配置。 */
  config?: () => RuntimeConfig['rendering']
  /** 元素注册表；缺省为内置元素注册表。 */
  elements?: ElementRegistry
  /** 解析器注册表；缺省为注册了内置 HTML / PDF 解析器的新注册表。 */
  parsers?: ParserRegistry
}

/**
 * 创建渲染运行时：编排「归一化 → 资源收集 → 数据展开与解析」。
 * 调用 `dispose()` 可取消尚未完成的渲染。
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
    options.parsers ?? createBuiltinParserRegistry(elements).registry
  const pending = new Set<AbortController>()
  const activePreviews = new Set<() => void>()

  async function execute(
    format: 'html' | 'pdf',
    document: PrintDocument,
    input: Record<string, unknown> | undefined,
    parseOptions: HtmlParseOptions | PdfParseOptions | undefined,
    execution: RenderExecutionOptions,
    preview = false,
  ) {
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
      return {
        execution: { durationMs: performance.now() - started },
        output: result.output,
        warnings: result.warnings,
      }
    }

    const pagedParser =
      preview && format === 'html'
        ? parser.preparePreview?.bind(parser)
        : undefined
    const prepared = pagedParser
      ? await prepareDocumentForPreview(
          document,
          input,
          elements,
          execution.signal,
        )
      : prepareDocument(document, input, elements)
    execution.signal?.throwIfAborted()
    const warnings = [...prepared.warnings]
    const renderOptions: HtmlParseOptions = {
      ...effectiveParseOptions,
      onProgress: execution.onProgress,
      onWarning(message) {
        warnings.push(message)
        parseOptions?.onWarning?.(message)
        execution.onWarning?.(message)
      },
      signal: execution.signal,
      waitIfPaused: execution.waitIfPaused,
    }
    const output =
      pagedParser && prepared.document.pages.length > 8
        ? pagedParser(prepared.document, renderOptions)
        : await parser.parse(prepared.document, renderOptions)
    return {
      execution: { durationMs: performance.now() - started },
      output,
      warnings,
    }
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

  /** 仅准备浏览器预览，不提前生成屏外页面 HTML。 */
  async function preview(
    document: PrintDocument,
    input?: Record<string, unknown>,
    execution: RenderExecutionOptions = {},
  ): Promise<PreviewContent> {
    const { output, warnings } = await runExecution(
      'html',
      document,
      input,
      undefined,
      execution,
      true,
    )
    if (typeof output === 'string') {
      return { html: output, warnings }
    }
    if (output instanceof Blob) {
      throw new Error('HTML parser must return preview content')
    }
    return { paged: output, warnings }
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

  /** 终止运行时：中止所有进行中的渲染并以取消异常拒绝。 */
  function dispose(): void {
    for (const disposePreview of activePreviews) {
      disposePreview()
    }
    for (const controller of pending) {
      controller.abort(
        new DesignerException(trans('parser.runtime.cancelled'), {
          code: 'render.cancelled',
        }),
      )
    }
  }

  /** 单次渲染的完整生命周期：归一化文档 → 收集资源 → 等待暂停 → 执行渲染，并统一取消与告警去重。 */
  async function runExecution(
    format: 'html' | 'pdf',
    document: PrintDocument,
    input: Record<string, unknown> | undefined,
    parseOptions: HtmlParseOptions | PdfParseOptions | undefined,
    execution: RenderExecutionOptions,
    preview = false,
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
      let pendingPreview: PagedPreview | undefined
      let retained = false
      try {
        await execution.waitIfPaused?.()
        controller.signal.throwIfAborted()
        const result = await execute(
          format,
          normalizedDocument,
          input,
          format === 'html' && fonts
            ? { ...parseOptions, fontCss: fonts.css }
            : parseOptions,
          { ...execution, signal: controller.signal },
          preview,
        )
        if (
          typeof result.output !== 'string' &&
          !(result.output instanceof Blob)
        ) {
          pendingPreview = result.output
        }
        await execution.waitIfPaused?.()
        controller.signal.throwIfAborted()
        const warnings = [...new Set([...resourceWarnings, ...result.warnings])]
        result.warnings.splice(0, result.warnings.length, ...warnings)
        if (pendingPreview) {
          const paged = pendingPreview
          const dispose = () => {
            if (!activePreviews.delete(dispose)) {
              return
            }
            try {
              paged.dispose()
            } finally {
              fonts?.dispose()
            }
          }
          activePreviews.add(dispose)
          retained = true
          return {
            ...result,
            output: {
              dispose,
              frameHtml: paged.frameHtml.bind(paged),
              pages: paged.pages,
              renderPage: paged.renderPage.bind(paged),
              toHTML: paged.toHTML.bind(paged),
            },
          }
        }
        return result
      } finally {
        if (!retained) {
          try {
            pendingPreview?.dispose()
          } finally {
            fonts?.dispose()
          }
        }
      }
    } finally {
      pending.delete(controller)
      execution.signal?.removeEventListener('abort', abort)
    }
  }

  return { dispose, html, pdf, preview }
}

/** 渲染运行时：{@link createRenderRuntime} 的返回值，提供 `html` / `pdf` / `preview` / `dispose`。 */
export type RenderRuntime = ReturnType<typeof createRenderRuntime>

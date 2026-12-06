import { cloneDeep } from 'es-toolkit'

import type { ErrorRuntime } from '../components/error-fallback/core'
import type { ElementRegistry } from '../core/element-registry'
import type { RuntimeConfigOptions } from '../core/runtime-config'
import type { PageNode, PrintDocument } from '../core/types'
import type { HtmlResult, PdfResult } from '../designer-types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '../parser'
import type { ParserRegistry } from '../parser/types'
import type { BrowserOutputOptions } from './browser-output'
import type {
  BrowserPrintResult,
  DefaultPrintOptions,
  PrintRouteOptions,
  PrintTarget,
  PrintTargetId,
  PrintTargetOptions,
  PrintTargetResult,
} from './print-target'
import type { RegistryOptions } from './registries'

import { createErrorRuntime } from '../components/error-fallback/core'
import { buildSampleInput } from '../core/data-source'
import {
  deserializeDocument,
  resolveDocumentTemplate,
} from '../core/document-model'
import { createRuntimeConfig } from '../core/runtime-config'
import { builtinElements } from '../elements'
import { createRenderRuntime } from '../parser'
import { createBrowserOutput } from './browser-output'
import { createDocumentOutput } from './document-output'
import { routePrint, validatePrintTargets } from './print-target'
import { createRegistries } from './registries'

/** 创建打印器的配置项：在注册表选项与渲染配置基础上指定错误出口。 */
export interface PrinterOptions extends RegistryOptions, RuntimeConfigOptions {
  /** 宿主提供的错误运行时；缺省时使用内置的全局错误出口。 */
  errors?: ErrorRuntime
  /** 可由 print() 选择的外部打印目标。 */
  printTargets?: readonly PrintTarget[]
}

/**
 * 创建面向宿主的高层打印器：注入打印数据 input 后输出 HTML / PDF、
 * 打开预览或调起浏览器打印。不加载任何编辑 UI，适合业务系统集成。
 *
 * 每次调用都对模板与数据做深拷贝，输出方法互不影响；错误统一捕获后
 * 经 `errors.capture` 上报并原样抛出。实例用完调用 `dispose()` 释放。
 *
 * @returns 打印器实例：`toHTML` / `toPDF` / `preview` / `print` 输出方法，
 * `document` 文档查询、`errors` 错误出口与 `dispose`。
 *
 * @example
 * ```ts
 * const printer = createPrinter()
 * try {
 *   const { html, warnings } = await printer.toHTML(template, input)
 * } finally {
 *   printer.dispose()
 * }
 * ```
 */
export function createPrinter<
  Options extends PrinterOptions = PrinterOptions & {
    printTargets?: undefined
  },
>(options?: Options) {
  type DefaultResult = Options extends PrinterOptions & {
    printTargets?: undefined
  }
    ? BrowserPrintResult
    : unknown
  const targets = [...(options?.printTargets ?? [])]
  validatePrintTargets(targets)
  const config = createRuntimeConfig(options)
  const errors = options?.errors ?? createErrorRuntime()
  const registries: { elements: ElementRegistry; parsers: ParserRegistry } =
    createRegistries({
      builtinElements: options?.elements ? [] : builtinElements,
      ...options,
    })
  const { elements, parsers } = registries
  const runtime = createRenderRuntime({
    config: () => config.rendering,
    elements,
    parsers,
  })
  const browser = createBrowserOutput(() => config.rendering.imageLoadTimeoutMs)
  let disposed = false
  function assertActive(): void {
    if (disposed) {
      throw new Error('Print renderer has been disposed')
    }
  }
  const output = createDocumentOutput(runtime, browser, assertActive)

  /** 统一执行输出操作：实例已释放时抛错，异常经错误运行时捕获后原样抛出。 */
  async function execute<Result>(
    source: string,
    operation: () => Promise<Result>,
  ): Promise<Result> {
    assertActive()
    try {
      return await operation()
    } catch (error) {
      await errors.capture(error, { source })
      throw error
    }
  }

  /** 模板 + 打印数据 → 注入数据后的 HTML 文本（含告警与执行信息）。 */
  function toHTML(
    template: PrintDocument,
    data: Record<string, unknown>,
    parseOptions?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<HtmlResult> {
    return execute('runtime.html', () =>
      output.toHTML(
        cloneDeep(template),
        cloneDeep(data),
        parseOptions,
        execution,
      ),
    )
  }

  /** 模板 + 打印数据 → PDF Blob（含告警与执行信息）。 */
  function toPDF(
    template: PrintDocument,
    data: Record<string, unknown>,
    parseOptions?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<PdfResult> {
    return execute('runtime.pdf', () =>
      output.toPDF(
        cloneDeep(template),
        cloneDeep(data),
        parseOptions,
        execution,
      ),
    )
  }

  /** 在 iframe 中打开打印预览，返回可嵌入页面并持有 `close()` 的预览句柄。 */
  function preview(
    template: PrintDocument,
    data: Record<string, unknown>,
    outputOptions?: BrowserOutputOptions,
  ) {
    return execute('runtime.preview', () =>
      output.preview(cloneDeep(template), cloneDeep(data), outputOptions),
    )
  }

  /** 调用插件声明的打印目标。 */
  function print<T extends PrintTargetId>(
    template: PrintDocument,
    data: Record<string, unknown>,
    options: NoInfer<PrintTargetOptions<T>> & { target: T },
  ): Promise<PrintTargetResult<T>>
  /** 调用实例默认打印目标；无默认目标时调起浏览器打印。 */
  function print(
    template: PrintDocument,
    data: Record<string, unknown>,
    options?: DefaultPrintOptions,
  ): Promise<DefaultResult>
  function print(
    template: PrintDocument,
    data: Record<string, unknown>,
    outputOptions?: PrintRouteOptions,
  ) {
    return execute('runtime.print', () =>
      routePrint(targets, template, data, outputOptions, (options) =>
        output.print(cloneDeep(template), cloneDeep(data), options),
      ),
    )
  }

  /** 释放打印器：关闭预览句柄、中止进行中的输出并终止渲染运行时；重复调用无副作用。 */
  function dispose(): void {
    if (disposed) {
      return
    }
    disposed = true
    runtime.dispose()
    browser.dispose()
  }

  return {
    dispose,
    document: {
      /** 生成模板中声明的示例打印输入。 */
      getSampleInput(template: PrintDocument) {
        assertActive()
        return cloneDeep(buildSampleInput(template))
      },
      /** 按本实例的元素配置规范化外部文档。 */
      normalize(raw: unknown) {
        assertActive()
        try {
          return deserializeDocument(cloneDeep(raw), elements)
        } catch (error) {
          void errors.capture(error, { source: 'runtime.document.normalize' })
          throw error
        }
      },
      /** 解析指定页面的生效模板；页码从 1 开始。 */
      resolveTemplate(
        template: PrintDocument,
        page: PageNode,
        pageNumber?: number,
      ) {
        assertActive()
        return cloneDeep(resolveDocumentTemplate(template, page, pageNumber))
      },
    },
    elements,
    errors,
    parsers,
    preview,
    print,
    toHTML,
    toPDF,
  }
}

/** 打印器实例：{@link createPrinter} 的返回值。 */
export type Printer = ReturnType<typeof createPrinter>

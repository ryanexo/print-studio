import type { RenderProgress } from '../core/render/render-task'
import type { PrintDocument } from '../core/types'
import type { PagedPreview } from './preview-document'
/**
 * 解析器抽象：任何解析器（HTML / PDF / 图片 / 未来的打印机直连协议……）
 * 都实现同一接口并注册到注册表，调用方按 id 取用，可整体替换。
 */

import {
  INITIAL_PARSER_VERSION,
  resolveParserVersion,
} from '../core/parser-version'
import { trans } from '../locales/runtime'

/**
 * 解析器契约：将打印文档转换为某种输出（HTML、PDF 等）的可替换实现。
 *
 * 自定义解析器实现此接口后，经 `parserRegistry.register(parser)` 注册，
 * 调用方按 `id`（与可选 `version`）从注册表取用，可整体替换内置实现。
 *
 * @example
 * ```ts
 * parserRegistry.register({
 *   id: 'svg',
 *   label: 'SVG 解析器',
 *   parse: async (document) => buildSvg(document),
 * })
 * ```
 */
export interface DocumentParser<TOutput, TOptions = Record<string, never>> {
  /** 注册表内的唯一标识 */
  id: string
  /** 显示名称 */
  label: string
  /** 将文档解析为输出结果；入参文档已完成属性归一化与数据展开。 */
  parse(document: PrintDocument, options?: TOptions): Promise<TOutput>
  /**
   * 初始版本 HTML 解析器可提供按页预览；未提供时预览仍使用完整 HTML。
   * 输入已完成分页；会话自行管理页面资源，并在关闭或中止时由运行时释放。
   */
  preparePreview?(document: PrintDocument, options: TOptions): PagedPreview
  /**
   * 完整渲染实现：自行完成数据展开、准备与解析的全流程。
   *
   * 声明非缺省 `version` 的解析器必须提供；缺省版本的内置流程
   * （准备 → 解析）由渲染运行时编排，不走此方法。
   */
  render?: (
    document: PrintDocument,
    execution: {
      /** 渲染模板时注入的实际打印数据。 */
      input?: Record<string, unknown>
      /** 渲染进度回调，按阶段上报完成数与总数。 */
      onProgress?: (progress: RenderProgress) => void
      /** 透传给当前解析器的格式专属选项。 */
      options?: TOptions
      /** 外部取消信号；中止后解析器应停止执行并拒绝。 */
      signal?: AbortSignal
      /** 暂停等待钩子；返回的 Promise 兑现后继续执行。 */
      waitIfPaused?: () => Promise<void>
    },
  ) => Promise<{
    /** 解析生成的最终输出产物。 */
    output: TOutput
    /** 展开与渲染过程中收集的告警列表。 */
    warnings: string[]
  }>
  /** 解析器版本号；文档按其 `parserVersion` 选择对应实现，缺省为 `1.0.0`。 */
  version?: string
}

/**
 * 解析器注册表：按 `id` 与版本管理解析器，同一 `id` 可共存多个版本。
 *
 * @example
 * ```ts
 * const registry = new ParserRegistry()
 * registry.register(new HtmlParser())
 * const parser = registry.get<string>('html')
 * ```
 */
export class ParserRegistry {
  private parsers = new Map<
    string,
    Map<string, DocumentParser<unknown, unknown>>
  >()

  /** 按 `id` 与版本取解析器；不存在时返回 `undefined`。 */
  get<TOutput = unknown, TOptions = Record<string, never>>(
    id: string,
    version = INITIAL_PARSER_VERSION,
  ): DocumentParser<TOutput, TOptions> | undefined {
    return this.parsers.get(id)?.get(version) as
      DocumentParser<TOutput, TOptions> | undefined
  }

  /** 列出全部已注册解析器（含各版本）。 */
  list(): DocumentParser<unknown, unknown>[] {
    return [...this.parsers.values()].flatMap((versions) => [
      ...versions.values(),
    ])
  }

  /**
   * 注册解析器。
   *
   * @throws 同 `id` 同版本重复注册，或非缺省版本缺少 `render` 实现时抛 `Error`。
   */
  register(parser: DocumentParser<unknown, unknown>): void {
    const version = resolveParserVersion(parser.version)
    if (version !== INITIAL_PARSER_VERSION && !parser.render) {
      throw new Error(
        `Parser version ${version} must provide a complete render implementation`,
      )
    }
    const versions = this.parsers.get(parser.id) ?? new Map()
    if (versions.has(version)) {
      throw new Error(
        trans('parser.types.duplicateParser', { parserId: parser.id }),
      )
    }
    versions.set(version, parser)
    this.parsers.set(parser.id, versions)
  }

  /** 注销指定 `id` 与版本的解析器；返回是否实际移除。 */
  unregister(id: string, version = INITIAL_PARSER_VERSION): boolean {
    const versions = this.parsers.get(id)
    const removed = versions?.delete(version) ?? false
    if (versions?.size === 0) {
      this.parsers.delete(id)
    }
    return removed
  }
}

import type { RenderProgress } from '@/core/render/render-task'
import type { PrintDocument } from '@/core/types'
/**
 * 解析器抽象：任何解析器（HTML / PDF / 图片 / 未来的打印机直连协议……）
 * 都实现同一接口并注册到注册表，调用方按 id 取用，可整体替换。
 */

import {
  INITIAL_PARSER_VERSION,
  resolveParserVersion,
} from '@/core/parser-version'
import { trans } from '@/locales/runtime'

export interface DocumentParser<TOutput, TOptions = Record<string, never>> {
  /** 注册表内的唯一标识 */
  id: string
  /** 显示名称 */
  label: string
  parse(document: PrintDocument, options?: TOptions): Promise<TOutput>
  render?: (
    document: PrintDocument,
    execution: {
      input?: Record<string, unknown>
      onProgress?: (progress: RenderProgress) => void
      options?: TOptions
      signal?: AbortSignal
      waitIfPaused?: () => Promise<void>
    },
  ) => Promise<{ output: TOutput; warnings: string[] }>
  version?: string
}

export class ParserRegistry {
  private parsers = new Map<
    string,
    Map<string, DocumentParser<unknown, unknown>>
  >()

  get<TOutput = unknown, TOptions = Record<string, never>>(
    id: string,
    version = INITIAL_PARSER_VERSION,
  ): DocumentParser<TOutput, TOptions> | undefined {
    return this.parsers.get(id)?.get(version) as
      DocumentParser<TOutput, TOptions> | undefined
  }

  list(): DocumentParser<unknown, unknown>[] {
    return [...this.parsers.values()].flatMap((versions) => [
      ...versions.values(),
    ])
  }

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

  unregister(id: string, version = INITIAL_PARSER_VERSION): boolean {
    const versions = this.parsers.get(id)
    const removed = versions?.delete(version) ?? false
    if (versions?.size === 0) {
      this.parsers.delete(id)
    }
    return removed
  }
}

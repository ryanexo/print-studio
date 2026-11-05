import type { PrintDocument } from '@/core/types'
/**
 * 解析器抽象：任何解析器（HTML / PDF / 图片 / 未来的打印机直连协议……）
 * 都实现同一接口并注册到注册表，调用方按 id 取用，可整体替换。
 */

import { trans } from '@/locales/runtime'

export interface DocumentParser<TOutput, TOptions = Record<string, never>> {
  /** 注册表内的唯一标识 */
  id: string
  /** 显示名称 */
  label: string
  parse(document: PrintDocument, options?: TOptions): Promise<TOutput>
}

export class ParserRegistry {
  private parsers = new Map<string, DocumentParser<unknown, unknown>>()

  get<TOutput = unknown, TOptions = Record<string, never>>(
    id: string,
  ): DocumentParser<TOutput, TOptions> | undefined {
    return this.parsers.get(id) as DocumentParser<TOutput, TOptions> | undefined
  }

  list(): DocumentParser<unknown, unknown>[] {
    return [...this.parsers.values()]
  }

  register(parser: DocumentParser<unknown, unknown>): void {
    if (this.parsers.has(parser.id)) {
      throw new Error(
        trans('parser.types.duplicateParser', { parserId: parser.id }),
      )
    }
    this.parsers.set(parser.id, parser)
  }

  unregister(id: string): boolean {
    return this.parsers.delete(id)
  }
}

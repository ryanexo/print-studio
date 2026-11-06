import type { PrintDocument } from '@/core/types'
/**
 * 解析器入口：
 *  - 确保内置元素已注册（解析结果取决于元素注册表内容）
 *  - 注册内置解析器（HTML / PDF）
 *  - 提供开箱即用的便捷函数
 *
 * 外部系统接入：实现 DocumentParser 接口后 parserRegistry.register 即可，
 * 或注册自定义 ElementDefinition 扩展元素类型 —— 解析器自动获得新元素能力。
 */

import { expandDocument } from '@/core/document-expand'
import { resolvePageTemplates } from '@/core/document-model'
import { resolveDocumentVariables } from '@/core/document-variable-resolver'
import { registerBuiltinElements } from '@/elements'
import { trans } from '@/locales/runtime'

import type { HtmlParseOptions } from './html/html-parser'
import type { PdfParseOptions } from './pdf/pdf-parser'
import type { DocumentParser } from './types'

import { HtmlParser } from './html/html-parser'
import { PdfParser } from './pdf/pdf-parser'
import { ParserRegistry } from './types'

export type { DocumentParser, HtmlParseOptions, PdfParseOptions }
export { buildSampleInput } from '@/core/data-source'
export { expandDocument } from '@/core/document-expand'

registerBuiltinElements()

export const parserRegistry = new ParserRegistry()

parserRegistry.register(new HtmlParser())
parserRegistry.register(new PdfParser())

/** 文档 → 可直接 window.print() 的完整 HTML 字符串（不解析数据绑定，原始模板直出） */
export async function parseToHtml(
  document: PrintDocument,
  options?: HtmlParseOptions,
): Promise<string> {
  return getHtmlParser().parse(
    resolveDocumentVariables(resolvePageTemplates(document)),
    options,
  )
}

function getHtmlParser(): DocumentParser<string, HtmlParseOptions> {
  const parser = parserRegistry.get<string, HtmlParseOptions>('html')
  if (!parser) {
    throw new Error(trans('parser.index.htmlParserNotRegistered'))
  }
  return parser
}

/** 文档 → PDF Blob（可直接下载 / 上传 / 打印，不解析数据绑定） */
export async function parseToPdfBlob(
  document: PrintDocument,
  options?: PdfParseOptions,
): Promise<Blob> {
  return getPdfParser().parse(
    resolveDocumentVariables(resolvePageTemplates(document)),
    options,
  )
}

function getPdfParser(): DocumentParser<Blob, PdfParseOptions> {
  const parser = parserRegistry.get<Blob, PdfParseOptions>('pdf')
  if (!parser) {
    throw new Error(trans('parser.index.pdfParserNotRegistered'))
  }
  return parser
}

/**
 * 打印渲染主入口：模板 + 打印输入 → 注入数据后的 HTML。
 * 先经数据上下文展开（解析绑定表达式、物化循环区块），再交给 HTML 解析器，
 * 返回展开告警（取值失败 / 格式化器未知等）供调用方提示。
 */
export async function renderPrintTemplate(
  template: PrintDocument,
  input: Record<string, unknown>,
  options?: HtmlParseOptions,
): Promise<{ html: string; warnings: string[] }> {
  const { document, warnings } = expandDocument(template, input)
  const html = await getHtmlParser().parse(document, options)
  return { html, warnings }
}

/** 打印渲染主入口（PDF）：模板 + 打印输入 → PDF Blob */
export async function renderPrintTemplatePdf(
  template: PrintDocument,
  input: Record<string, unknown>,
  options?: PdfParseOptions,
): Promise<{ blob: Blob; warnings: string[] }> {
  const { document, warnings } = expandDocument(template, input)
  const blob = await getPdfParser().parse(document, options)
  return { blob, warnings }
}

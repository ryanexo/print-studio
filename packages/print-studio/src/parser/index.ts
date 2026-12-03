import type { PrintDocument } from '../core/types'
/**
 * 解析器入口：
 *  - 确保内置元素已注册（解析结果取决于元素注册表内容）
 *  - 注册内置解析器（HTML / PDF）
 *  - 提供开箱即用的便捷函数
 *
 * 外部系统接入：实现 DocumentParser 接口后 parserRegistry.register 即可，
 * 或注册自定义 ElementDefinition 扩展元素类型 —— 解析器自动获得新元素能力。
 */
import type { DocumentParser } from './types'
import type { HtmlParseOptions } from './v1.0.0/html-parser'
import type { PdfParseOptions } from './v1.0.0/pdf-parser'

import { createRenderRuntime } from './render-runtime'

export type { DocumentParser, HtmlParseOptions, PdfParseOptions }
export { buildSampleInput } from '../core/data-source'
export { expandDocument } from '../core/document-expand'
export { createBuiltinParserRegistry, parserRegistry } from './registry'
export { createRenderRuntime } from './render-runtime'
export type { RenderExecutionOptions, RenderRuntime } from './render-runtime'

/**
 * 文档 → 可直接 `window.print()` 的完整 HTML 字符串。
 *
 * 原始模板直出：绑定表达式与循环区块保持原样，不注入打印数据。
 *
 * @param document - 待转换的打印文档。
 * @param options - HTML 解析选项。
 * @returns 完整 HTML 文本。
 */
export async function parseToHtml(
  document: PrintDocument,
  options?: HtmlParseOptions,
): Promise<string> {
  const runtime = createRenderRuntime()
  try {
    const result = await runtime.html(document, undefined, options)
    return result.html
  } finally {
    runtime.dispose()
  }
}

/**
 * 文档 → PDF Blob，可直接下载、上传或保存。
 *
 * 原始模板直出：绑定表达式与循环区块保持原样，不注入打印数据。
 *
 * @param document - 待转换的打印文档。
 * @param options - PDF 解析选项。
 * @returns PDF 二进制内容。
 */
export async function parseToPdfBlob(
  document: PrintDocument,
  options?: PdfParseOptions,
): Promise<Blob> {
  const runtime = createRenderRuntime()
  try {
    const result = await runtime.pdf(document, undefined, options)
    return result.blob
  } finally {
    runtime.dispose()
  }
}

/**
 * 打印渲染主入口：模板 + 打印数据 input → 注入数据后的 HTML。
 *
 * 先经数据上下文展开（解析绑定表达式、物化循环区块），再交给 HTML 解析器。
 *
 * @param template - 打印模板文档。
 * @param input - 渲染模板时注入的实际业务数据。
 * @param options - HTML 解析选项。
 * @returns HTML 文本与展开告警（取值失败、格式化器未知等），供调用方提示。
 *
 * @example
 * ```ts
 * const { html, warnings } = await renderPrintTemplate(template, {
 *   order: { number: 'SO-001' },
 * })
 * ```
 */
export async function renderPrintTemplate(
  template: PrintDocument,
  input: Record<string, unknown>,
  options?: HtmlParseOptions,
): Promise<{ html: string; warnings: string[] }> {
  const runtime = createRenderRuntime()
  try {
    const { html, warnings } = await runtime.html(template, input, options)
    return { html, warnings }
  } finally {
    runtime.dispose()
  }
}

/**
 * 打印渲染主入口（PDF）：模板 + 打印数据 input → PDF Blob。
 *
 * 展开流程与 {@link renderPrintTemplate} 一致，输出为 PDF。
 *
 * @param template - 打印模板文档。
 * @param input - 渲染模板时注入的实际业务数据。
 * @param options - PDF 解析选项。
 * @returns PDF 二进制内容与展开告警。
 */
export async function renderPrintTemplatePdf(
  template: PrintDocument,
  input: Record<string, unknown>,
  options?: PdfParseOptions,
): Promise<{ blob: Blob; warnings: string[] }> {
  const runtime = createRenderRuntime()
  try {
    const { blob, warnings } = await runtime.pdf(template, input, options)
    return { blob, warnings }
  } finally {
    runtime.dispose()
  }
}

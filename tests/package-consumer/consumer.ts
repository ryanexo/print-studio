import type { PrintJob } from '@printstack/bridge'
import type {
  Designer,
  DocumentNormalizationResult,
  PluginContext,
  PrintDocument,
  Printer,
  PrinterOptions,
} from '@printstack/print-studio'

import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin, createPrintTarget } from '@printstack/bridge/studio'
import {
  createBem,
  createBlankDocument,
  createDesigner,
  createPrinter,
  defineElement,
} from '@printstack/print-studio'
import { Client } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'

export type { PrintDocument }
export {
  Client,
  createBem,
  createBlankDocument,
  createDesigner,
  createPrintClient,
  createPrinter,
  createPrintPlugin,
  createWebSocketServer,
  defineElement,
}

declare module '@printstack/print-studio' {
  interface PrintTargetTypes {
    custom: { options: { queue: string }; result: { ticket: number } }
  }
}

// 校验发布声明保留具体类型和公开 API 边界。
type IsAny<T> = 0 extends 1 & T ? true : false
type AssertNotAny<T extends false> = T
type HtmlOutput = Awaited<ReturnType<Printer['toHTML']>>
type PdfOutput = Awaited<ReturnType<Printer['toPDF']>>
type AssertNever<T extends never> = T
export type ComponentBoundary = AssertNever<
  | Extract<'context' | 'store', keyof Designer>
  | Extract<'panels' | 'slots' | 'tabs', keyof PluginContext>
  | Extract<'previewComponent', keyof Parameters<typeof defineElement>[0]>
  | Extract<'registerElementPreview', keyof PluginContext['canvas']>
>

export type PublicTypes = [
  AssertNotAny<IsAny<PrintDocument>>,
  AssertNotAny<IsAny<PrinterOptions>>,
  AssertNotAny<IsAny<DocumentNormalizationResult>>,
  AssertNotAny<IsAny<Printer['elements']>>,
  AssertNotAny<IsAny<Printer['parsers']>>,
  AssertNotAny<IsAny<HtmlOutput['html']>>,
  AssertNotAny<IsAny<PdfOutput['blob']>>,
]

export function render(document: PrintDocument): Promise<PrintJob> {
  const printer = createPrinter({
    printTargets: [createPrintTarget({ client: createPrintClient() })],
  })
  // @ts-expect-error 字符串不是打印文档。
  void printer.toHTML('invalid', {})
  // @ts-expect-error 目标参数由 Bridge 的模块扩充约束。
  void printer.print(document, {}, { copies: 'invalid', target: 'desktop' })
  return printer.print(document, {}, { copies: 1, target: 'desktop' })
}

export function printDesktop(): Promise<PrintJob> {
  const studio = createDesigner()
  return studio.print({}, { copies: 1, target: 'desktop' })
}

export function printInBrowser(
  document: PrintDocument,
): Promise<{ warnings: string[] }> {
  return createPrinter().print(document, {})
}

export function printCustom(): Promise<{ ticket: number }> {
  const studio = createDesigner()
  // @ts-expect-error 浏览器打印不是内置目标。
  void studio.print({}, { target: 'browser' })
  // @ts-expect-error 已引入的目标不允许兜底为任意字符串。
  void studio.print({}, { target: 'unknown' })
  // @ts-expect-error 第三方目标的必填选项会被检查。
  void studio.print({}, { target: 'custom' })
  return studio.print({}, { queue: 'test', target: 'custom' })
}

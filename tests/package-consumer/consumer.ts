import type { PrintDocument } from '@printstack/print-studio'

import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin, createPrintTarget } from '@printstack/bridge/studio'
import { createDesigner } from '@printstack/print-studio'
import { createBem } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'
import { SForm } from '@printstack/print-studio/ui'
import { useDesigner } from '@printstack/print-studio/vue'
import { Client } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'

export type { PrintDocument }
export {
  Client,
  createBem,
  createDesigner,
  createPrintClient,
  createPrinter,
  createPrintPlugin,
  createWebSocketServer,
  SForm,
  useDesigner,
}

// 校验声明在两种模块格式下均保留具体类型。
type IsAny<T> = 0 extends 1 & T ? true : false
type AssertNotAny<T extends false> = T
type Printer = ReturnType<typeof createPrinter>
type HtmlOutput = Awaited<ReturnType<Printer['toHTML']>>
type PdfOutput = Awaited<ReturnType<Printer['toPDF']>>
export type PublicTypes = [
  AssertNotAny<IsAny<PrintDocument>>,
  AssertNotAny<IsAny<Printer['elements']>>,
  AssertNotAny<IsAny<Printer['parsers']>>,
  AssertNotAny<IsAny<HtmlOutput['html']>>,
  AssertNotAny<IsAny<PdfOutput['blob']>>,
]

export function render(document: PrintDocument) {
  const printer = createPrinter({
    printTargets: [createPrintTarget({ client: createPrintClient() })],
  })
  // @ts-expect-error 字符串不是打印文档。
  void printer.toHTML('invalid', {})
  // @ts-expect-error 目标参数由 Bridge 的模块扩充约束。
  void printer.print(document, {}, { copies: 'invalid', target: 'desktop' })
  return printer.print(document, {}, { copies: 1, target: 'desktop' })
}

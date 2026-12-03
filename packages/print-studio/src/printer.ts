export { deserializeDocument } from './core/document-model'
export type { ElementDefinition } from './core/element-registry'
export type { PrintDocument } from './core/types'
export { builtinElements } from './elements'
export { createBuiltinElementRegistry } from './elements'
export { barcodeElement } from './elements/definitions/barcode-element'
export { ellipseElement } from './elements/definitions/ellipse-element'
export { imageElement } from './elements/definitions/image-element'
export { lineElement } from './elements/definitions/line-element'
export { penElement } from './elements/definitions/pen-element'
export { qrcodeElement } from './elements/definitions/qrcode-element'
export { rectElement } from './elements/definitions/rect-element'
export { tableElement } from './elements/definitions/table-element'
export { textElement } from './elements/definitions/text-element'
export type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from './parser'
export type {
  BrowserOutputOptions,
  PreviewHandle,
} from './runtime/browser-output'
export { createPrinter } from './runtime/print-renderer'
export type { Printer, PrinterOptions } from './runtime/print-renderer'
export type {
  BrowserPrintResult,
  PrintTarget,
  PrintTargetId,
  PrintTargetOptions,
  PrintTargetRequest,
  PrintTargetResult,
  PrintTargetTypes,
} from './runtime/print-target'

export type { PluginResources } from './runtime/registries'

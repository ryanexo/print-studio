/**
 * 元素注册入口：把内置元素定义注册到全局注册表。
 * 新增元素 = 新建定义文件 + 在此登记，设计器与解析器自动获得该元素的全部能力。
 */

import {
  cloneElementDefinition,
  ElementRegistry,
  elementRegistry,
} from '@/core/element-registry'

import { barcodeElement } from './definitions/barcode-element'
import { ellipseElement } from './definitions/ellipse-element'
import { imageElement } from './definitions/image-element'
import { lineElement } from './definitions/line-element'
import { penElement } from './definitions/pen-element'
import { qrcodeElement } from './definitions/qrcode-element'
import { rectElement } from './definitions/rect-element'
import { tableElement } from './definitions/table-element'
import { textElement } from './definitions/text-element'

let registered = false

export const builtinElements = [
  textElement,
  rectElement,
  ellipseElement,
  lineElement,
  penElement,
  imageElement,
  barcodeElement,
  qrcodeElement,
  tableElement,
]

export function registerBuiltinElements(): void {
  if (registered) {
    return
  }
  registered = true
  for (const definition of builtinElements) {
    elementRegistry.register(definition)
  }
}

export function createBuiltinElementRegistry(): ElementRegistry {
  const registry = new ElementRegistry()
  for (const definition of builtinElements) {
    registry.register(cloneElementDefinition(definition))
  }
  return registry
}

export type { TableMergeRule } from './table/table-style'
export { elementRegistry } from '@/core/element-registry'

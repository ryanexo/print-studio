import type { Component } from 'vue'

import type { ElementDefinition } from '../../core/element-registry'
import type { DesignerPlugin } from './internal-plugin'

import { PEN_ELEMENT_TYPE } from '../../elements/definitions/pen-element'
import BarcodePreview from '../components/previews/barcode-preview.vue'
import EllipsePreview from '../components/previews/ellipse-preview.vue'
import ImagePreview from '../components/previews/image-preview.vue'
import LinePreview from '../components/previews/line-preview.vue'
import PenPreview from '../components/previews/pen-preview.vue'
import QrcodePreview from '../components/previews/qrcode-preview.vue'
import RectPreview from '../components/previews/rect-preview.vue'
import TablePreview from '../components/previews/table-preview.vue'
import TextPreview from '../components/previews/text-preview.vue'
import {
  getElementPreview,
  registerElementPreview,
} from '../services/element-previews'

const previews: [string, Component][] = [
  ['barcode', BarcodePreview],
  ['ellipse', EllipsePreview],
  ['image', ImagePreview],
  ['line', LinePreview],
  [PEN_ELEMENT_TYPE, PenPreview],
  ['qrcode', QrcodePreview],
  ['rect', RectPreview],
  ['table', TablePreview],
  ['text', TextPreview],
]

/** 内置元素预览插件：为未声明预览组件的元素注册画布预览，元素注册表变化时补齐。 */
export const elementPreviewsPlugin: DesignerPlugin = {
  name: 'builtin:element-previews',
  setup(ctx) {
    const bindings = new Map<
      string,
      { definition: ElementDefinition; release: () => void }
    >()
    function sync(): void {
      for (const [type, component] of previews) {
        const definition = ctx.elements.get(type)
        const binding = bindings.get(type)
        if (binding?.definition === definition) {
          continue
        }
        if (binding) {
          binding.release()
          bindings.delete(type)
        }
        if (definition && !getElementPreview(ctx.elements, definition)) {
          const release = registerElementPreview(
            ctx.elements,
            definition,
            component,
          )
          bindings.set(type, { definition, release })
        }
      }
    }
    sync()
    const unsubscribe = ctx.events.on('elements:changed', sync)
    return () => {
      unsubscribe()
      for (const binding of bindings.values()) {
        binding.release()
      }
      bindings.clear()
    }
  },
}

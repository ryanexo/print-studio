import type { Component } from 'vue'

import BarcodePreview from '@/designer/components/previews/barcode-preview.vue'
import EllipsePreview from '@/designer/components/previews/ellipse-preview.vue'
import ImagePreview from '@/designer/components/previews/image-preview.vue'
import LinePreview from '@/designer/components/previews/line-preview.vue'
import PenPreview from '@/designer/components/previews/pen-preview.vue'
import QrcodePreview from '@/designer/components/previews/qrcode-preview.vue'
import RectPreview from '@/designer/components/previews/rect-preview.vue'
import TablePreview from '@/designer/components/previews/table-preview.vue'
import TextPreview from '@/designer/components/previews/text-preview.vue'
import { PEN_ELEMENT_TYPE } from '@/elements/definitions/pen-element'

import type { DesignerPlugin } from './types'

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
    const disposers: (() => void)[] = []
    function sync(): void {
      for (const [type, component] of previews) {
        const definition = ctx.elements.get(type)
        if (definition && definition.previewComponent === undefined) {
          disposers.push(ctx.elements.registerPreview(type, component))
        }
      }
    }
    sync()
    const unsubscribe = ctx.events.on('elements:changed', sync)
    return () => {
      unsubscribe()
      for (const dispose of disposers.reverse()) {
        dispose()
      }
    }
  },
}

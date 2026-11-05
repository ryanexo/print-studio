import type { Component } from 'vue'

import BarcodePreview from '@/elements/previews/barcode-preview.vue'
import EllipsePreview from '@/elements/previews/ellipse-preview.vue'
import ImagePreview from '@/elements/previews/image-preview.vue'
import LinePreview from '@/elements/previews/line-preview.vue'
import QrcodePreview from '@/elements/previews/qrcode-preview.vue'
import RectPreview from '@/elements/previews/rect-preview.vue'
import TablePreview from '@/elements/previews/table-preview.vue'
import TextPreview from '@/elements/previews/text-preview.vue'

import type { DesignerPlugin } from './types'

const previews: [string, Component][] = [
  ['barcode', BarcodePreview],
  ['ellipse', EllipsePreview],
  ['image', ImagePreview],
  ['line', LinePreview],
  ['qrcode', QrcodePreview],
  ['rect', RectPreview],
  ['table', TablePreview],
  ['text', TextPreview],
]

export const elementPreviewsPlugin: DesignerPlugin = {
  name: 'builtin:element-previews',
  setup(ctx) {
    const disposers: (() => void)[] = []
    function sync(): void {
      for (const [type, component] of previews) {
        const definition = ctx.elements.get(type)
        if (!definition || definition.previewComponent !== undefined) {
          continue
        }
        definition.previewComponent = component
        disposers.push(() => {
          if (definition.previewComponent === component) {
            delete definition.previewComponent
          }
        })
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

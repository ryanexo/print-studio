import { defineComponent, h } from 'vue'
import type { DesignerPlugin } from '@printstack/print-studio/vue'
import type { ElementLayoutPatch } from '@printstack/print-studio/core'

export const businessPanelPlugin: DesignerPlugin = {
  name: 'business:document-panel',
  setup(ctx) {
    const panel = defineComponent({
      setup() {
        return () =>
          h(
            'p',
            { style: 'padding:12px' },
            `当前选中 ${ctx.getSelection().ids.length} 个元素`,
          )
      },
    })
    const offPanel = ctx.store().panel.register({
      id: 'business:selection',
      icon: 'layers',
      title: () => '业务选区',
      component: panel,
    })
    const offRule = ctx
      .store()
      .layout.register('business:page-top', (document) => {
        const patches: ElementLayoutPatch[] = []
        for (const page of document.pages) {
          const top = page.margins?.top ?? 0
          for (const node of page.elements) {
            if (!node.locked && !node.points && node.y < top) {
              patches.push({ id: node.id, patch: { y: top } })
            }
          }
        }
        return patches
      })
    return () => {
      offRule()
      offPanel()
    }
  },
}

import { defineElement } from '@printstack/print-studio/core'
import type { DesignerPlugin } from '@printstack/print-studio/vue'

export const alignLeftPlugin: DesignerPlugin = {
  name: 'business:align-left',
  setup(ctx) {
    return ctx.commands.registerScoped([
      {
        id: 'business.alignLeft',
        title: '业务向左对齐',
        group: 'edit',
        order: 30,
        shortcut: 'Ctrl+Shift+L',
        enabled() {
          return ctx.getSelection().nodes.length > 0
        },
        run(context) {
          if (context.getSelection().nodes.length === 0) {
            return
          }
          context.store().element.align('left')
        },
      },
    ])
  },
}

export const brandBlock = defineElement({
  type: 'business-brand-block',
  label: '品牌色块',
  icon: 'rect',
  order: 100,
  defaultSize: { width: 40, height: 10 },
  createProps() {
    return {}
  },
  inspectorSections: [],
  toHtml() {
    return '<div style="width:100%;height:100%;background:#164b85"></div>'
  },
  toPdf(ctx) {
    ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
      fill: '#164b85',
    })
  },
})

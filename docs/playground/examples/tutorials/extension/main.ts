import { definePlugin } from '@printstack/print-studio'

import { openTemplate } from '../../designer'
import template from '../../shipping-label/template.json'

const studio = openTemplate(template)
const plugin = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'docs:template-audit',
    version: '1.0.0',
    permissions: ['events', 'commands'],
  },
  setup(context) {
    context.commands.register({
      id: 'docs.audit-template',
      title: '检查当前模板',
      group: 'help',
      run() {
        console.info('当前模板：', studio.document.data.name)
      },
    })
    return context.events.on('selection:changed', ({ ids }) =>
      console.info('已选择：', ids.length),
    )
  },
})
await studio.use(plugin)
await studio.mount({ el: document.body })

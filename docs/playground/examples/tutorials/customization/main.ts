import { createDesigner } from '@printstack/print-studio'
import { defineElement } from '@printstack/print-studio/core'

import template from './template.json'

const badge = defineElement({
  type: 'guide-badge',
  label: '业务徽章',
  icon: 'app',
  order: 90,
  defaultSize: { width: 60, height: 12 },
  inspectorSections: [],
  createProps: () => ({ label: '复核通过' }),
  toHtml: ({ props }) =>
    `<strong>${props.label === '复核通过' ? '复核通过' : '待复核'}</strong>`,
  async toPdf({ draw, node, props }) {
    await draw.text({
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      text: String(props.label),
      color: '#18334f',
      fontFamily: 'Microsoft YaHei',
      fontSizePt: 14,
      fontWeight: 700,
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1.2,
      letterSpacingPt: 0,
    })
  },
})
const studio = createDesigner({
  resources: [{ elements: () => [badge] }],
  storage: false,
})
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
studio.document.loadJson(JSON.stringify(template))
await studio.mount({ el: document.body })

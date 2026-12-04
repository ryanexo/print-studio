import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
  DOCUMENT_VERSION,
} from '@printstack/print-studio/core'

import { renderTemplate } from '../render'

function createQualityLabel() {
  const registry = createBuiltinElementRegistry()
  const page = createPage(60, 40, '质检标签')
  page.templateId = 'template-none'
  page.elements.push(
    createElement(
      'text',
      {
        x: 4,
        y: 4,
        width: 52,
        height: 8,
        props: { text: '质检标签 · {{ inspection.result }}', fontSize: 13 },
      },
      registry,
    ),
    createElement(
      'text',
      {
        x: 4,
        y: 16,
        width: 52,
        height: 18,
        props: {
          text: '工单 {{ inspection.order }}\n批次 {{ inspection.lot }}',
          fontSize: 10,
        },
      },
      registry,
    ),
  )
  return { name: '工厂质检标签', version: DOCUMENT_VERSION, pages: [page] }
}

await renderTemplate(createQualityLabel(), {
  inspection: { order: 'WO-0842', lot: 'L-1204-A', result: '合格' },
})

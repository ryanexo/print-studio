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
      'rect',
      {
        x: 0,
        y: 0,
        width: 60,
        height: 10,
        props: {
          fill: '#14453d',
          stroke: '#14453d',
          strokeWidth: 0.3,
          radius: 1,
        },
      },
      registry,
    ),
    createElement(
      'text',
      {
        x: 3,
        y: 0,
        width: 54,
        height: 10,
        props: {
          text: '质检标签 · {{ inspection.result }}',
          fontSize: 11,
          fontWeight: '700',
          color: '#ffffff',
          verticalAlign: 'middle',
        },
      },
      registry,
    ),
    createElement(
      'text',
      {
        x: 3,
        y: 14,
        width: 38,
        height: 22,
        props: {
          text: '工单 {{ inspection.order }}\n批次 {{ inspection.lot }}\n{{ inspection.inspector }}',
          fontSize: 9,
          lineHeight: 1.5,
        },
      },
      registry,
    ),
    createElement(
      'qrcode',
      {
        x: 44,
        y: 22,
        width: 12,
        height: 12,
        props: {
          value: 'QC:{{ inspection.order }}:{{ inspection.lot }}',
          level: 'M',
        },
      },
      registry,
    ),
    createElement(
      'rect',
      {
        x: 0,
        y: 38.6,
        width: 60,
        height: 1.4,
        props: { fill: '#c9a23f', stroke: '#c9a23f', strokeWidth: 0 },
      },
      registry,
    ),
  )
  return { name: '工厂质检标签', version: DOCUMENT_VERSION, pages: [page] }
}

await renderTemplate(createQualityLabel(), {
  inspection: {
    order: 'WO-0842',
    lot: 'L-1204-A',
    result: '合格',
    inspector: '质检员 韩工',
  },
})

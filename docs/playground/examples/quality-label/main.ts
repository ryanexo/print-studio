import { createDesigner } from '@printstack/print-studio'

import { renderTemplate } from '../render'

function createQualityLabel() {
  const studio = createDesigner({ storage: false })
  try {
    studio.document.rename('工厂质检标签')
    const page = studio.page.active
    studio.template.detach(page)
    page.update({ height: 40, name: '质检标签', width: 60 })
    page.elements.add({
      height: 10,
      props: {
        fill: '#14453d',
        stroke: '#14453d',
        strokeWidth: 0.3,
        radius: 1,
      },
      type: 'rect',
      width: 60,
      x: 0,
      y: 0,
    })
    page.elements.add({
      height: 10,
      props: {
        fontSize: 11,
        fontWeight: '700',
        color: '#ffffff',
        text: '质检标签 · {{ inspection.result }}',
        verticalAlign: 'middle',
      },
      type: 'text',
      width: 54,
      x: 3,
      y: 0,
    })
    page.elements.add({
      height: 22,
      props: {
        fontSize: 9,
        lineHeight: 1.5,
        text: '工单 {{ inspection.order }}\n批次 {{ inspection.lot }}\n{{ inspection.inspector }}',
      },
      type: 'text',
      width: 38,
      x: 3,
      y: 14,
    })
    page.elements.add({
      height: 12,
      props: {
        level: 'M',
        value: 'QC:{{ inspection.order }}:{{ inspection.lot }}',
      },
      type: 'qrcode',
      width: 12,
      x: 44,
      y: 22,
    })
    page.elements.add({
      height: 1.4,
      props: { fill: '#c9a23f', stroke: '#c9a23f', strokeWidth: 0 },
      type: 'rect',
      width: 60,
      x: 0,
      y: 38.6,
    })
    return studio.document.data
  } finally {
    studio.dispose()
  }
}

await renderTemplate(createQualityLabel(), {
  inspection: {
    order: 'WO-0842',
    lot: 'L-1204-A',
    result: '合格',
    inspector: '质检员 韩工',
  },
})

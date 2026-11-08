import type { PrintDocument } from 'print-studio'
import type { ElementNode } from 'print-studio/core'
import { createPrintStudio } from 'print-studio'
import { createPage, DOCUMENT_VERSION } from 'print-studio/core'
import { createEditorContext } from 'print-studio/vue'

export const orderInput = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, index) => {
    return { name: `商品 ${index + 1}`, quantity: 2, amount: (index + 1) * 10 }
  }),
}

function requireElement(node: ElementNode | null): ElementNode {
  if (!node) {
    throw new Error('目标容器不存在')
  }
  return node
}

export function createOrderDocument(): PrintDocument {
  const initialDocument: PrintDocument = {
    version: DOCUMENT_VERSION,
    name: '订单与商品标签',
    pages: [createPage(210, 297, '订单')],
  }
  const ctx = createEditorContext({ initialDocument, storage: false })

  try {
    const store = ctx.store()
    const orderPageId = store.page.activeId
    store.dataSource.upsert({
      key: 'order',
      label: '订单',
      schema: [
        { name: 'number', type: 'string' },
        { name: 'customer', type: 'string' },
      ],
      sampleData: orderInput.order,
    })
    store.dataSource.upsert({
      key: 'items',
      label: '商品明细',
      schema: [
        {
          name: 'item',
          type: 'array',
          children: [
            { name: 'name', type: 'string' },
            { name: 'quantity', type: 'number' },
            { name: 'amount', type: 'number' },
          ],
        },
      ],
      sampleData: orderInput.items.slice(0, 2),
    })

    const stationery = store.template.create()
    store.template.rename(stationery.id, '公司抬头与页码')
    store.template.enterEdit(stationery.id)
    store.template.updatePage(stationery.page.id, {
      width: 210,
      height: 297,
      margins: { top: 25, right: 10, bottom: 20, left: 10 },
    })
    const header = requireElement(
      store.element.add(
        'text',
        {
          x: 10,
          y: 8,
          width: 190,
          height: 10,
        },
        stationery.page.id,
      ),
    )
    store.element.updateProps(header.id, {
      text: '示例公司 · {{ $document.documentName }}',
      fontSize: 16,
    })
    const footer = requireElement(
      store.element.add(
        'text',
        {
          x: 10,
          y: 283,
          width: 190,
          height: 8,
        },
        stationery.page.id,
      ),
    )
    store.element.updateProps(footer.id, {
      text: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页',
      textAlign: 'center',
      fontSize: 9,
    })
    store.template.exitEdit()
    store.template.applyToPages([orderPageId], stationery.id)

    const title = requireElement(
      store.element.add(
        'text',
        {
          x: 10,
          y: 27,
          width: 190,
          height: 10,
        },
        orderPageId,
      ),
    )
    store.element.updateProps(title.id, {
      text: '订单：{{ order.number }}    客户：{{ order.customer }}',
    })
    const table = requireElement(
      store.element.add(
        'table',
        {
          x: 10,
          y: 42,
          width: 190,
        },
        orderPageId,
      ),
    )
    store.element.update(table.id, { bindings: { rows: 'items' } })
    store.element.updateProps(table.id, {
      columns: [
        { title: '商品', bind: 'name', width: 3, align: 'left' },
        { title: '数量', bind: 'quantity', width: 1, align: 'right' },
        {
          title: '金额',
          bind: 'amount',
          width: 2,
          align: 'right',
          format: { type: 'number', digits: 2 },
        },
      ],
      rows: [],
      heightMode: 'auto',
      pagination: {
        crossPage: true,
        repeatHeader: true,
        rowsPerPage: 20,
        fillEmptyRows: false,
        positionMode: 'flow',
      },
      summary: {
        enabled: true,
        position: 'bottom',
        scope: 'lastPage',
        columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } },
      },
    })
    const signature = requireElement(
      store.element.add(
        'text',
        {
          x: 10,
          y: 70,
          width: 120,
          height: 12,
        },
        orderPageId,
      ),
    )
    store.element.updateProps(signature.id, {
      text: '收货人签字：____________',
    })
    const follow = store.followBlock.create(
      orderPageId,
      [signature.id],
      { kind: 'element', id: table.id },
      5,
      '签收区域',
    )
    if (!follow) {
      throw new Error('签收区域布局无效')
    }

    store.page.add(210, 297, '商品标签')
    const labelPageId = store.page.activeId
    store.template.applyToPages([labelPageId], stationery.id)
    const label = requireElement(
      store.element.add(
        'text',
        {
          x: 10,
          y: 30,
          width: 55,
          height: 20,
        },
        labelPageId,
      ),
    )
    store.element.updateProps(label.id, {
      text: '商品：{{ name }}\n数量：{{ quantity | number:0 }}',
      fontSize: 10,
    })
    const labels = store.repeatGroup.create(labelPageId, [label.id])
    if (!labels) {
      throw new Error('标签循环区块创建失败')
    }
    store.repeatGroup.update(labels.id, {
      collection: 'items',
      direction: 'grid',
      columns: 3,
      gapX: 5,
      gapY: 3,
      positionMode: 'flow',
    })

    const json = JSON.stringify(store.document.getDocument())
    store.document.loadJson(json)
    return store.document.getDocument()
  } finally {
    ctx.dispose?.()
  }
}

export async function renderOrder() {
  const template = createOrderDocument()
  const studio = createPrintStudio()
  try {
    const html = await studio.toHTML(template, orderInput)
    const pdf = await studio.toPDF(template, orderInput)
    return { template, html, pdf }
  } finally {
    studio.dispose()
  }
}

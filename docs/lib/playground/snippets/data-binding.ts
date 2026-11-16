import { createDesigner } from '@printstack/print-studio'
import type {
  DesignStudio,
  ElementNode,
  ElementPatch,
  EntityHandle,
  PageHandle,
} from '@printstack/print-studio'

type BoundElement = EntityHandle<ElementNode, ElementPatch>

export const bindingInput = {
  order: {
    number: 'SO-002',
    amount: 98,
    customer: { name: '李先生' },
    code: 'so002',
    date: '2026-01-15',
  },
  items: [{ name: '纸张' }, { name: '墨盒' }],
}

export function configureDataSources(studio: DesignStudio) {
  studio.dataSource.upsert({
    key: 'order',
    label: '订单',
    description: '打印输入中的 order 对象',
    schema: [
      { name: 'number', type: 'string' },
      { name: 'amount', type: 'number' },
      {
        name: 'customer',
        type: 'object',
        children: [{ name: 'name', type: 'string' }],
      },
    ],
    sampleData: {
      number: 'SO-001',
      amount: 1280,
      customer: { name: '张女士' },
      code: 'so001',
      date: '2026-01-15',
    },
  })
  studio.dataSource.upsert({
    key: 'items',
    label: '明细',
    schema: [
      {
        name: 'item',
        type: 'array',
        children: [{ name: 'name', type: 'string' }],
      },
    ],
    sampleData: [{ name: '纸张' }],
  })
  return studio.dataSource.list
}

export function addBoundElements(studio: DesignStudio) {
  const page = studio.page.active
  const text = page.elements.add({
    type: 'text',
    x: 10,
    y: 20,
    width: 180,
    height: 30,
    props: {
      content: {
        format: 'plain',
        value:
          '订单：{{ order.number }}\n客户：{{ order.customer.name }}\n金额：{{ order.amount | currency:¥:2 }}',
      },
      autoHeight: true,
    },
  })
  const table = page.elements.add({
    type: 'table',
    x: 10,
    y: 60,
    width: 180,
    bindings: { rows: 'items' },
    props: {
      columns: [{ title: '商品', bind: 'name', width: 1, align: 'left' }],
      rows: [],
    },
  })
  return { page, text, table }
}

export function unbindBoundElements(
  page: PageHandle,
  text: BoundElement,
  table: BoundElement,
) {
  page.elements.updateProps(text, {
    content: { format: 'plain', value: '固定说明，不使用业务绑定' },
  })
  page.elements.update(table, { bindings: {} })
  page.elements.updateProps(table, { rows: [['纸张'], ['墨盒']] })
}

export async function renderSampleAndReal(studio: DesignStudio) {
  const sample = await studio.export.html()
  const real = await studio.export.html(bindingInput)
  return { real, sample }
}

export function createBindingWorkspace(): DesignStudio {
  const studio = createDesigner({ storage: false })
  studio.document.create() // 从空白文档开始搭建
  configureDataSources(studio)
  addBoundElements(studio)
  return studio
}

import { createDesigner } from '@printstack/print-studio'
import type { DesignStudio } from '@printstack/print-studio'

export const outputCases = [
  {
    id: 'empty',
    label: '空数组',
    input: { customer: { name: '张女士' }, items: [] },
  },
  {
    id: 'long',
    label: '长文本',
    input: {
      customer: { name: '需要换行的客户名称'.repeat(12) },
      items: [{ name: '明细结束标记' }],
    },
  },
  {
    id: 'pages',
    label: '跨页明细',
    input: {
      customer: { name: '张女士' },
      items: Array.from({ length: 45 }, (_, index) => {
        return { name: `商品-${index + 1}` }
      }),
    },
  },
]

export function buildOutputCase(studio: DesignStudio) {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  const page = studio.page.active
  studio.template.detach(page)
  page.update({
    width: 100,
    height: 120,
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
  })
  const image = page.elements.add({
    type: 'image',
    x: 80,
    y: 10,
    width: 10,
    height: 10,
  })
  page.elements.updateProps(image, {
    src:
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#164b85"/></svg>',
      ),
    fit: 'contain',
  })
  const customer = page.elements.add({
    type: 'text',
    x: 10,
    y: 10,
    width: 65,
    height: 30,
  })
  page.elements.updateProps(customer, {
    content: { format: 'plain', value: '客户：{{ customer.name }}' },
    fontSize: 10,
  })
  const table = page.elements.add({
    type: 'table',
    x: 10,
    y: 45,
    width: 80,
    bindings: { rows: 'items' },
  })
  page.elements.updateProps(table, {
    columns: [{ title: '商品名称', bind: 'name', width: 1 }],
    rows: [],
    heightMode: 'auto',
    pagination: {
      crossPage: true,
      repeatHeader: true,
      rowsPerPage: 8,
      fillEmptyRows: false,
      positionMode: 'flow',
    },
  })
}

export async function renderOutputCase(input: Record<string, unknown>) {
  const studio = createDesigner({ storage: false })
  try {
    buildOutputCase(studio)
    return await studio.toHTML(input)
  } finally {
    studio.dispose()
  }
}

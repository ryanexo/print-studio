import { createDesigner } from '@printstack/print-studio'

export function createBooklet() {
  const studio = createDesigner({ storage: false })
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  const page = studio.page.active
  const base = studio.template.create({ name: '公司页脚' })
  base.page.update({ width: 210, height: 297 })
  base.page.elements.add({
    type: 'text',
    x: 10,
    y: 282,
    width: 190,
    height: 8,
    props: {
      content: {
        format: 'plain',
        value: '{{ $document.pageNumber }} / {{ $document.pageCount }}',
      },
    },
  })
  const booklet = studio.template.create({ name: '双面报告' })
  booklet.update({
    baseTemplateId: base.id,
    facingPages: true,
    background: '#ffffff',
  })
  booklet.page.update({
    width: 210,
    height: 297,
    margins: { top: 25, right: 15, bottom: 20, left: 20 },
  })
  booklet.page.elements.add({
    type: 'text',
    x: 20,
    y: 10,
    width: 170,
    props: { content: { format: 'plain', value: '报告 · 奇数页' } },
  })
  const evenPage = booklet.evenPage
  if (evenPage) {
    evenPage.update({ margins: { top: 25, right: 20, bottom: 20, left: 15 } })
    evenPage.elements.add({
      type: 'text',
      x: 15,
      y: 10,
      width: 170,
      props: {
        content: { format: 'plain', value: '报告 · 偶数页' },
        textAlign: 'right',
      },
    })
  }
  const secondPage = studio.page.create({ name: '第二页' })
  studio.template.apply(booklet, [page, secondPage])
  return { studio, base, booklet, page, secondPage }
}

export function createLabelsWithFollowChain() {
  const studio = createDesigner({ storage: false })
  const page = studio.page.active
  page.update({ margins: { top: 15, right: 10, bottom: 15, left: 10 } })
  const label = page.elements.add({
    type: 'text',
    x: 10,
    y: 20,
    width: 55,
    height: 18,
    props: {
      content: {
        format: 'plain',
        value: '{{ name }}\n{{ price | currency:¥:2 }}',
      },
    },
  })
  const code = page.elements.add({
    type: 'qrcode',
    x: 10,
    y: 40,
    width: 18,
    height: 18,
    props: { value: '{{ url }}' },
  })
  const repeat = studio.repeatGroup.create({
    pageId: page.id,
    elementIds: [label.id, code.id],
    collection: 'items',
    name: '标签',
    direction: 'grid',
    columns: 3,
    gapX: 5,
    gapY: 4,
    positionMode: 'flow',
  })
  if (!repeat) {
    throw new Error('标签创建失败')
  }
  const total = page.elements.add({
    type: 'text',
    x: 10,
    y: 80,
    width: 150,
    props: {
      content: { format: 'plain', value: '本批次：{{ batch.number }}' },
    },
  })
  const summary = studio.followBlock.create({
    pageId: page.id,
    elementIds: [total.id],
    target: { kind: 'repeatGroup', id: repeat.id },
    gap: 5,
    name: '批次信息',
  })
  if (!summary) {
    throw new Error('批次信息创建失败')
  }
  const signature = page.elements.add({
    type: 'text',
    x: 10,
    y: 100,
    width: 150,
    props: { content: { format: 'plain', value: '经办人：____________' } },
  })
  const finalBlock = studio.followBlock.create({
    pageId: page.id,
    elementIds: [signature.id],
    target: { kind: 'followBlock', id: summary.id },
    gap: 8,
  })
  if (!finalBlock) {
    throw new Error('签字区域创建失败')
  }
  repeat.update({ columns: 2, gapX: 10 })
  summary.update({ name: '批次与合计', gap: 6 })
  return { studio, page, label, code, repeat, summary, finalBlock }
}

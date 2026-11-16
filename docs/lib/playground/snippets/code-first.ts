import { createDesigner } from '@printstack/print-studio'

export async function createNoticeHtml() {
  const studio = createDesigner({ storage: false })
  try {
    studio.document.rename('客户通知单')
    studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
    const page = studio.page.active
    page.update({ width: 210, height: 297, name: '通知单' })
    page.elements.add({
      type: 'text',
      x: 20,
      y: 30,
      width: 170,
      height: 20,
      props: {
        content: {
          format: 'plain',
          value: '尊敬的 {{ customer.name }}，您的订单已发货。',
        },
        fontSize: 14,
      },
    })
    const result = await studio.toHTML({ customer: { name: '张女士' } })
    return { ...result, json: studio.export.json() }
  } finally {
    studio.dispose()
  }
}

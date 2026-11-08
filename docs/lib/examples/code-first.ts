import { createPrintStudio } from 'print-studio'

export async function createNoticeHtml() {
  const studio = createPrintStudio({ storage: false })
  try {
    studio.document.rename('客户通知单')
    const page = studio.page.active ?? studio.page.create()
    page.update({ width: 210, height: 297, name: '通知单' })
    page.elements.add({
      type: 'text',
      x: 20,
      y: 30,
      width: 170,
      height: 20,
      props: {
        text: '尊敬的 {{ customer.name }}，您的订单已发货。',
        fontSize: 14,
      },
    })
    const result = await studio.toHTML({ customer: { name: '张女士' } })
    return { ...result, json: studio.export.json() }
  } finally {
    studio.dispose()
  }
}

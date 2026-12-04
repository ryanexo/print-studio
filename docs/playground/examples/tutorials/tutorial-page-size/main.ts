import template from '../../sales-order/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
const page = studio.page.active.data
if (!page) throw new Error('模板没有页面')
document.body.textContent = `${page.width} × ${page.height} mm · 页边距 ${JSON.stringify(page.margins)}`

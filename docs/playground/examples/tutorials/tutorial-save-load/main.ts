import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
const saved = JSON.stringify(studio.document.data)
studio.document.rename('临时名称')
studio.document.loadJson(saved)
document.body.textContent = `已恢复：${studio.document.data.name}`

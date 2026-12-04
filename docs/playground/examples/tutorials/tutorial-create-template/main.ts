import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
document.body.textContent = `${studio.document.data.name} · ${studio.document.data.dataSources?.length ?? 0} 个数据源`

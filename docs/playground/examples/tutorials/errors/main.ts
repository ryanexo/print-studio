import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
try {
  studio.document.loadJson('{invalid json')
} catch (error) {
  document.body.textContent = `已捕获：${String(error)}`
}

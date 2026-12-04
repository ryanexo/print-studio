import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'
import { input } from '../../shipping-label/data'

const studio = openTemplate(template)
const preview = await studio.preview(input, { container: document.body })
window.addEventListener('pagehide', () => preview.close(), { once: true })

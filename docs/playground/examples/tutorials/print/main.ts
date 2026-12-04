import template from '../../shipping-label/template.json'
import { input } from '../../shipping-label/data'
import { renderTemplate } from '../../render'

await renderTemplate(template, input)

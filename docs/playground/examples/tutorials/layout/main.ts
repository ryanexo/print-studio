import template from '../../sales-order/template.json'
import { input } from '../../sales-order/data'
import { renderTemplate } from '../../render'

await renderTemplate(template, input)

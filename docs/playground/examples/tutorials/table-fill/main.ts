import template from '../../warehouse-order/template.json'
import { input } from '../../warehouse-order/data'
import { renderTemplate } from '../../render'

await renderTemplate(template, input)

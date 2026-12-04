import template from '../../batch-pdf/template.json'
import { batch, input } from '../../batch-pdf/data'
import { renderTemplate } from '../../render'

await renderTemplate(template, input, batch)

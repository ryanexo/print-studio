import { batch, input } from './data'
import { renderTemplate } from '../render'
import template from './template.json'

await renderTemplate(template, input, batch)

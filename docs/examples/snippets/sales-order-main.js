import { createDesigner } from '@printstack/print-studio'

import { buildOrder, orderInput } from './order'

const studio = createDesigner({ storage: false })
buildOrder(studio)
const result = await studio.toHTML(orderInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(orderInput)
    return pdf.blob
  },
  print: () => studio.print(orderInput),
}

import { createDesigner } from '@printstack/print-studio'

import { buildShippingLabel, shippingLabelInput } from './shipping-label'

const studio = createDesigner({ storage: false })
buildShippingLabel(studio)
const result = await studio.toHTML(shippingLabelInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(shippingLabelInput)
    return pdf.blob
  },
  print: () => studio.print(shippingLabelInput),
}

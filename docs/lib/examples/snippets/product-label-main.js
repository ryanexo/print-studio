import { createDesigner } from '@printstack/print-studio'

import { buildProductLabels, productLabelInput } from './product-label'

const studio = createDesigner({ storage: false })
buildProductLabels(studio)
const result = await studio.toHTML(productLabelInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(productLabelInput)
    return pdf.blob
  },
  print: () => studio.print(productLabelInput),
}

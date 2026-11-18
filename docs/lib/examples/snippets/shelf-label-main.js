import { createDesigner } from '@printstack/print-studio'

import { buildShelfLabels, shelfLabelInput } from './shelf-label'

const studio = createDesigner({ storage: false })
buildShelfLabels(studio)
const result = await studio.toHTML(shelfLabelInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(shelfLabelInput)
    return pdf.blob
  },
  print: () => studio.print(shelfLabelInput),
}

import { createDesigner } from '@printstack/print-studio'

import { batchCodesInput, buildBatchCodes } from './batch-codes'

const studio = createDesigner({ storage: false })
buildBatchCodes(studio)
const result = await studio.toHTML(batchCodesInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(batchCodesInput)
    return pdf.blob
  },
  print: () => studio.print(batchCodesInput),
}

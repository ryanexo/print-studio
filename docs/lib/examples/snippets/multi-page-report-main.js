import { createDesigner } from '@printstack/print-studio'

import { buildMultiPageReport, multiPageReportInput } from './multi-page-report'

const studio = createDesigner({ storage: false })
buildMultiPageReport(studio)
const result = await studio.toHTML(multiPageReportInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(multiPageReportInput)
    return pdf.blob
  },
  print: () => studio.print(multiPageReportInput),
}

import { createDesigner } from '@printstack/print-studio'

import { buildWarehouseOrder, warehouseOrderInput } from './warehouse-order'

const studio = createDesigner({ storage: false })
buildWarehouseOrder(studio)
const result = await studio.toHTML(warehouseOrderInput)
document.body.innerHTML = result.html
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(warehouseOrderInput)
    return pdf.blob
  },
  print: () => studio.print(warehouseOrderInput),
}

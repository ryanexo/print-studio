import { createDesigner } from '@printstack/print-studio'

import { downloadBlobs, exportShippingLabelsBatch } from './batch-pdf'
import {
  createShippingLabelDocument,
  shippingLabelInput,
} from './shipping-label'

const recipients = [
  {
    ...shippingLabelInput.customer,
    trackingNo: shippingLabelInput.order.trackingNo,
  },
  {
    address: '杭州市西湖区文一西路 96 号',
    name: '李先生',
    phone: '13900000000',
    trackingNo: 'SF102600119',
  },
]
const studio = createDesigner({
  initialDocument: createShippingLabelDocument(),
  storage: false,
})
const result = await studio.toHTML(shippingLabelInput)
const generate = document.createElement('button')

async function downloadBatch() {
  generate.disabled = true
  try {
    const results = await exportShippingLabelsBatch(recipients)
    downloadBlobs(results)
  } finally {
    generate.disabled = false
  }
}

document.body.innerHTML = result.html
generate.textContent = '生成并下载 PDF'
generate.onclick = downloadBatch
document.body.prepend(generate)
window.__pgOutput = {
  async pdf() {
    const pdf = await studio.toPDF(shippingLabelInput)
    return pdf.blob
  },
  print: () => studio.print(shippingLabelInput),
}

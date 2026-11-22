import { downloadBlobs, exportShippingLabelsBatch } from './batch-pdf'
import { buildShippingLabel, shippingLabelInput } from './shipping-label'
import { mountBusinessCase } from './mount-business-case'

const recipients = [
  {
    ...shippingLabelInput.customer,
    trackingNo: shippingLabelInput.order.trackingNo,
  },
  {
    name: '李先生',
    phone: '13900000000',
    address: '杭州市西湖区文一西路 96 号',
    trackingNo: 'SF102600119',
  },
]

export async function mountBatchPdfDesigner(
  shapes: Parameters<typeof mountBusinessCase>[2],
): Promise<void> {
  const workspace = document.createElement('div')
  workspace.style.cssText =
    'height:100%;display:grid;grid-template-rows:auto minmax(0,1fr)'
  const actions = document.createElement('div')
  actions.style.cssText =
    'display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px'
  const generate = document.createElement('button')
  generate.textContent = `生成 ${recipients.length} 份面单 PDF`
  const status = document.createElement('span')
  status.setAttribute('role', 'status')
  const downloads = document.createElement('div')
  downloads.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px'
  actions.append(generate, status, downloads)
  const container = document.createElement('div')
  workspace.append(actions, container)
  document.body.append(workspace)

  const studio = await mountBusinessCase(
    buildShippingLabel,
    shippingLabelInput,
    shapes,
    container,
  )

  generate.onclick = async () => {
    generate.disabled = true
    downloads.replaceChildren()
    status.textContent = '正在生成 PDF…'
    try {
      const results = await exportShippingLabelsBatch(
        recipients,
        studio.document.data,
      )
      const warnings = results.reduce(
        (total, { result }) => total + result.warnings.length,
        0,
      )
      status.textContent = `已生成 ${results.length} 份 PDF；告警 ${warnings} 条`
      for (const entry of results) {
        const download = document.createElement('button')
        download.textContent = `下载 ${entry.file}`
        download.onclick = () => downloadBlobs([entry])
        downloads.append(download)
      }
    } catch (error) {
      status.textContent = 'PDF 生成失败'
      await studio.errors.capture(error, { source: 'playground.batch-pdf' })
    } finally {
      generate.disabled = false
    }
  }
}

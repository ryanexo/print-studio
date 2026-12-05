import { createDesigner } from '@printstack/print-studio'
import { createSeedDocument } from '@printstack/print-studio/core'

const storageKey = 'print-studio:first-order'
const saved = localStorage.getItem(storageKey)
const studio = createDesigner({
  initialDocument: createSeedDocument(),
  onSave: async (template) => {
    localStorage.setItem(storageKey, JSON.stringify(template))
  },
})

try {
  if (saved) {
    studio.document.loadJson(saved)
  } else {
    studio.document.rename('订单样张')
    studio.dataSource.upsert({
      key: 'order',
      label: '订单',
      type: 'object',
      schema: [{ name: 'number', label: '订单号', type: 'string' }],
      sampleData: { number: 'SO-1000' },
    })
    studio.page.active.elements.add({
      type: 'text',
      x: 20,
      y: 20,
      width: 100,
      height: 15,
      props: { text: '订单号：{{ order.number }}' },
    })
  }
  await studio.mount({ el: '#print-designer' })
} catch (error) {
  studio.dispose()
  throw error
}

const input = { order: { number: 'SO-1001' } }
const preview = document.querySelector<HTMLButtonElement>('#order-preview')!
const print = document.querySelector<HTMLButtonElement>('#order-print')!
const status = document.querySelector<HTMLElement>('#order-status')!

async function output(run: () => Promise<{ warnings: string[] } | void>) {
  preview.disabled = print.disabled = true
  status.textContent = ''
  try {
    const result = await run()
    status.textContent = result?.warnings.join('；') ?? ''
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    preview.disabled = print.disabled = false
  }
}

preview.onclick = () => void output(() => studio.preview(input))
print.onclick = () =>
  void output(async () => {
    await studio.print(input)
  })
preview.disabled = print.disabled = false
window.addEventListener('pagehide', () => studio.dispose(), { once: true })

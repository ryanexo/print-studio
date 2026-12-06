import type { PrintDocument } from '@printstack/print-studio'

import { attachDesigner, loadBuiltinDocument } from '@printstack/print-studio'

import './styles.css'

const storageKey = 'print-studio:designer:document'

async function loadExample(
  id: string | null,
): Promise<PrintDocument | undefined> {
  switch (id) {
    case 'invoice':
      return loadBuiltinDocument('invoice')
    case 'shipping-label': {
      const [{ default: template }, { input }] = await Promise.all([
        import('../playground/examples/shipping-label/template.json'),
        import('../playground/examples/shipping-label/data'),
      ])
      return {
        ...(template as PrintDocument),
        dataSources: template.dataSources.map((source) => ({
          ...source,
          sampleData: input[source.key as keyof typeof input],
        })) as PrintDocument['dataSources'],
      }
    }
    case 'product-label': {
      const [{ default: template }, { input }] = await Promise.all([
        import('../playground/examples/product-label/template.json'),
        import('../playground/examples/product-label/data'),
      ])
      return {
        ...(template as PrintDocument),
        dataSources: [
          {
            key: 'items',
            label: '商品明细',
            type: 'array',
            sampleData: input.items,
            schema: [
              { name: 'name', label: '商品名', type: 'string' },
              { name: 'spec', label: '规格', type: 'string' },
              { name: 'price', label: '售价', type: 'number' },
              { name: 'memberPrice', label: '会员价', type: 'number' },
              { name: 'sku', label: '商品编码', type: 'string' },
            ],
          },
        ],
      }
    }
    case 'sales-order': {
      const [{ default: template }, { input }] = await Promise.all([
        import('../playground/examples/sales-order/template.json'),
        import('../playground/examples/sales-order/data'),
      ])
      return {
        ...(template as PrintDocument),
        dataSources: [
          {
            key: 'order',
            label: '订单',
            type: 'object',
            sampleData: input.order,
          },
          {
            key: 'rows',
            label: '业务明细',
            type: 'array',
            sampleData: input.rows,
          },
        ],
      }
    }
  }
}

const container = document.getElementById('designer')
if (!container) throw new Error('Designer container is missing')

// 教程样张独立于普通工作区的草稿，刷新时恢复原始样张。
const initialDocument = await loadExample(
  new URLSearchParams(window.location.search).get('example'),
)
const welcomeDocument = initialDocument
  ? undefined
  : JSON.stringify(await loadBuiltinDocument('welcome'))
const mounted = attachDesigner(container, {
  initialDocument,
  onError: (error) => console.error(error),
  persistPreferences: true,
  storage: initialDocument
    ? false
    : {
        get: () => localStorage.getItem(storageKey) ?? welcomeDocument ?? null,
        set: (document) => localStorage.setItem(storageKey, document),
      },
})

void mounted.ready.catch(console.error)

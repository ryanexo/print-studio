import type { EditorExample } from './editor-examples'

import batchCodes from '../../examples/snippets/batch-codes.ts?raw'
import batchPdfDesigner from '../../examples/snippets/batch-pdf-designer.ts?raw'
import batchPdf from '../../examples/snippets/batch-pdf.ts?raw'
import mountBusinessCase from '../../examples/snippets/mount-business-case.ts?raw'
import multiPageReport from '../../examples/snippets/multi-page-report.ts?raw'
import shelfLabel from '../../examples/snippets/shelf-label.ts?raw'
import shippingLabel from '../../examples/snippets/shipping-label.ts?raw'

const shippingShapes = `{
  order: { trackingNo: 'string' },
  customer: { name: 'string', phone: 'string', address: 'string' },
  items: [{ name: 'string', quantity: 'number' }],
}`

function defineBusinessCase(
  id: string,
  label: string,
  snippet: string,
  build: string,
  input: string,
  shapes: string,
): EditorExample {
  return {
    initialFile: `${id}.ts`,
    id,
    label,
    files: {
      'main.js': `import { ${build}, ${input} } from './${id}'
import { mountBusinessCase } from './mount-business-case'

await mountBusinessCase(${build}, ${input}, ${shapes})
`,
      [`${id}.ts`]: snippet,
      'mount-business-case.ts': mountBusinessCase,
    },
  }
}

export const businessCaseExamples: EditorExample[] = [
  defineBusinessCase(
    'shelf-label',
    '仓库货架标签',
    shelfLabel,
    'buildShelfLabels',
    'shelfLabelInput',
    `{
  zone: 'string',
  shelf: 'string',
  items: [{ name: 'string', location: 'string', code: 'string' }],
}`,
  ),
  defineBusinessCase(
    'shipping-label',
    '快递面单',
    shippingLabel,
    'buildShippingLabel',
    'shippingLabelInput',
    shippingShapes,
  ),
  defineBusinessCase(
    'batch-codes',
    '二维码与条形码批量打印',
    batchCodes,
    'buildBatchCodes',
    'batchCodesInput',
    `{
  assets: [{ name: 'string', assetNo: 'string', qrPayload: 'string' }],
}`,
  ),
  defineBusinessCase(
    'multi-page-report',
    '多页报表',
    multiPageReport,
    'buildMultiPageReport',
    'multiPageReportInput',
    `{
  report: { title: 'string', period: 'string' },
  rows: [{ date: 'string', channel: 'string', orders: 'number', amount: 'number' }],
}`,
  ),
  {
    initialFile: 'batch-pdf.ts',
    id: 'batch-pdf',
    label: 'PDF 批量导出',
    files: {
      'main.js': `import { mountBatchPdfDesigner } from './batch-pdf-designer'

await mountBatchPdfDesigner(${shippingShapes})
`,
      'batch-pdf-designer.ts': batchPdfDesigner,
      'batch-pdf.ts': batchPdf,
      'mount-business-case.ts': mountBusinessCase,
      'shipping-label.ts': shippingLabel,
    },
  },
]

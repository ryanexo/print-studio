import type { EditorExample } from './editor-examples'

import batchCodesMain from '../../examples/snippets/batch-codes-main.js?raw'
import batchCodesSource from '../../examples/snippets/batch-codes.ts?raw'
import batchPdfMain from '../../examples/snippets/batch-pdf-main.js?raw'
import batchPdfSource from '../../examples/snippets/batch-pdf.ts?raw'
import multiPageReportMain from '../../examples/snippets/multi-page-report-main.js?raw'
import multiPageReportSource from '../../examples/snippets/multi-page-report.ts?raw'
import orderFullSource from '../../examples/snippets/order.ts?raw'
import labelsMain from '../../examples/snippets/product-label-main.js?raw'
import labelsSource from '../../examples/snippets/product-label.ts?raw'
import orderFullMain from '../../examples/snippets/sales-order-main.js?raw'
import shelfLabelMain from '../../examples/snippets/shelf-label-main.js?raw'
import shelfLabelSource from '../../examples/snippets/shelf-label.ts?raw'
import shippingLabelMain from '../../examples/snippets/shipping-label-main.js?raw'
import shippingLabelSource from '../../examples/snippets/shipping-label.ts?raw'
import tableFillMain from '../../examples/snippets/warehouse-order-main.js?raw'
import tableFillSource from '../../examples/snippets/warehouse-order.ts?raw'

export const businessCaseExamples: EditorExample[] = [
  {
    files: { 'main.js': labelsMain, 'product-label.ts': labelsSource },
    id: 'labels',
    initialFile: 'product-label.ts',
    label: '商品标签',
  },
  {
    files: { 'main.js': tableFillMain, 'warehouse-order.ts': tableFillSource },
    id: 'table-fill',
    initialFile: 'warehouse-order.ts',
    label: '出入库单',
  },
  {
    files: { 'main.js': orderFullMain, 'order.ts': orderFullSource },
    id: 'order-full',
    initialFile: 'order.ts',
    label: '销售订单',
  },
  {
    files: { 'main.js': shelfLabelMain, 'shelf-label.ts': shelfLabelSource },
    id: 'shelf-label',
    initialFile: 'shelf-label.ts',
    label: '仓库货架标签',
  },
  {
    files: {
      'main.js': shippingLabelMain,
      'shipping-label.ts': shippingLabelSource,
    },
    id: 'shipping-label',
    initialFile: 'shipping-label.ts',
    label: '快递面单',
  },
  {
    files: { 'batch-codes.ts': batchCodesSource, 'main.js': batchCodesMain },
    id: 'batch-codes',
    initialFile: 'batch-codes.ts',
    label: '二维码与条形码批量打印',
  },
  {
    files: {
      'main.js': multiPageReportMain,
      'multi-page-report.ts': multiPageReportSource,
    },
    id: 'multi-page-report',
    initialFile: 'multi-page-report.ts',
    label: '多页报表',
  },
  {
    files: {
      'batch-pdf.ts': batchPdfSource,
      'main.js': batchPdfMain,
      'shipping-label.ts': shippingLabelSource,
    },
    id: 'batch-pdf',
    initialFile: 'batch-pdf.ts',
    label: 'PDF 批量导出',
  },
]

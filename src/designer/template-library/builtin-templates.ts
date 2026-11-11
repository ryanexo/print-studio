import type { PrintDocument } from '@/core/types'

import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import type { TemplateLibraryProvider } from './types'

const documents = {
  costSheet: () => import('./builtin/cost-sheet.json'),
  invoice: () => import('./builtin/invoice.json'),
  purchaseOrder: () => import('./builtin/purchase-order.json'),
  welcome: () => import('./builtin/welcome.json'),
}

async function loadDocument(
  key: keyof typeof documents,
): Promise<PrintDocument> {
  try {
    const module = await documents[key]()
    return structuredClone(module.default) as PrintDocument
  } catch (cause) {
    throw new DesignerException(
      trans('designer.templateLibrary.builtinFailed', { id: `builtin.${key}` }),
      { cause, code: 'template-library.builtin-failed' },
    )
  }
}

export function createBuiltinTemplateProvider(): TemplateLibraryProvider {
  return {
    id: 'builtin',
    list() {
      return [
        {
          category: trans('designer.templateLibrary.categoryBasic'),
          description: trans('designer.templateLibrary.welcomeDescription'),
          id: 'builtin.welcome',
          load: () => loadDocument('welcome'),
          name: trans('designer.templateLibrary.welcomeName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans(
            'designer.templateLibrary.purchaseOrderDescription',
          ),
          id: 'builtin.purchaseOrder',
          load: () => loadDocument('purchaseOrder'),
          name: trans('designer.templateLibrary.purchaseOrderName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.costSheetDescription'),
          id: 'builtin.costSheet',
          load: () => loadDocument('costSheet'),
          name: trans('designer.templateLibrary.costSheetName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.invoiceDescription'),
          id: 'builtin.invoice',
          load: () => loadDocument('invoice'),
          name: trans('designer.templateLibrary.invoiceName'),
        },
      ]
    },
    title: () => trans('designer.templateLibrary.builtinTitle'),
  }
}

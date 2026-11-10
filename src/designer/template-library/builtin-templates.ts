import type { ElementRegistry } from '@/core/element-registry'
import type { PrintDocument } from '@/core/types'

import {
  createDocumentVariablePath,
  serializeBindingVariable,
} from '@/core/binding-expression'
import {
  createBlankTemplate,
  createElement,
  createPage,
  DOCUMENT_VERSION,
} from '@/core/document-model'
import { trans } from '@/locales/runtime'

import type { TemplateLibraryProvider } from './types'

import { createCostSheetDocument } from './builtin/cost-sheet'
import { createInvoiceDocument } from './builtin/invoice'
import { createPurchaseOrderDocument } from './builtin/purchase-order'

/** 横向 A4（mm） */
const A4_LANDSCAPE = { height: 210, width: 297 }

/** 横向 A4 欢迎模板：日期使用文档内置变量 $document.now */
function createWelcomeDocument(elements: ElementRegistry): PrintDocument {
  const template = createBlankTemplate()
  template.page.width = A4_LANDSCAPE.width
  template.page.height = A4_LANDSCAPE.height

  const page = createPage(
    A4_LANDSCAPE.width,
    A4_LANDSCAPE.height,
    trans('designer.templateLibrary.welcomePageName'),
  )
  const now = serializeBindingVariable({
    args: ['yyyy-MM-dd HH:mm:ss'],
    formatter: 'date',
    path: createDocumentVariablePath('now'),
  })

  page.elements = [
    createElement(
      'text',
      {
        height: 20,
        name: trans('designer.templateLibrary.welcomeElementName'),
        props: {
          color: '#111111',
          fontSize: 16,
          letterSpacing: 0,
          lineHeight: 1.4,
          padding: 0,
          text: trans('designer.templateLibrary.welcomeText', { now }),
          textAlign: 'center',
          verticalAlign: 'middle',
        },
        width: 173,
        x: 18.5,
        y: 20,
      },
      elements,
    ),
  ]

  return {
    dataSources: [],
    name: trans('designer.templateLibrary.welcomeName'),
    pages: [page],
    templates: [template],
    version: DOCUMENT_VERSION,
  }
}

export function createBuiltinTemplateProvider(
  elements: ElementRegistry,
): TemplateLibraryProvider {
  return {
    id: 'builtin',
    list() {
      return [
        {
          category: trans('designer.templateLibrary.categoryBasic'),
          description: trans('designer.templateLibrary.welcomeDescription'),
          id: 'builtin.welcome',
          load: () => createWelcomeDocument(elements),
          name: trans('designer.templateLibrary.welcomeName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.purchaseOrderDescription'),
          id: 'builtin.purchaseOrder',
          load: () => createPurchaseOrderDocument(elements),
          name: trans('designer.templateLibrary.purchaseOrderName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.costSheetDescription'),
          id: 'builtin.costSheet',
          load: () => createCostSheetDocument(elements),
          name: trans('designer.templateLibrary.costSheetName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.invoiceDescription'),
          id: 'builtin.invoice',
          load: () => createInvoiceDocument(elements),
          name: trans('designer.templateLibrary.invoiceName'),
        },
      ]
    },
    title: () => trans('designer.templateLibrary.builtinTitle'),
  }
}

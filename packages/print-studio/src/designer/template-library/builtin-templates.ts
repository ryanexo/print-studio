import type { PrintDocument } from '../../core/types'
import type { TemplateLibraryProvider } from './types'

import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'
import welcomeDocumentJson from './builtin/welcome.json'

const documents = {
  costSheet: () => import('./builtin/cost-sheet.json'),
  invoice: () => import('./builtin/invoice.json'),
  purchaseOrder: () => import('./builtin/purchase-order.json'),
  welcome: () => import('./builtin/welcome.json'),
}

/**
 * 同步获取欢迎模板：设计器无业务上下文打开时的默认文档。
 * 欢迎模板自洽（仅 $document 变量、无业务数据源），适合作为首次体验入口。
 */
export function createWelcomeDocument(): PrintDocument {
  return structuredClone(welcomeDocumentJson) as PrintDocument
}

/** 加载内置模板文档；首次使用引导等宿主集成复用同一条加载链路。 */
export async function loadBuiltinDocument(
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
          load: () => loadBuiltinDocument('welcome'),
          name: trans('designer.templateLibrary.welcomeName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans(
            'designer.templateLibrary.purchaseOrderDescription',
          ),
          id: 'builtin.purchaseOrder',
          load: () => loadBuiltinDocument('purchaseOrder'),
          name: trans('designer.templateLibrary.purchaseOrderName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.costSheetDescription'),
          id: 'builtin.costSheet',
          load: () => loadBuiltinDocument('costSheet'),
          name: trans('designer.templateLibrary.costSheetName'),
        },
        {
          category: trans('designer.templateLibrary.categoryBusiness'),
          description: trans('designer.templateLibrary.invoiceDescription'),
          id: 'builtin.invoice',
          load: () => loadBuiltinDocument('invoice'),
          name: trans('designer.templateLibrary.invoiceName'),
        },
      ]
    },
    title: () => trans('designer.templateLibrary.builtinTitle'),
  }
}

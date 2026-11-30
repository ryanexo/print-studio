import type { DataSourceField } from './types'

import { trans } from '../locales/runtime'

/** 求值文档变量所需的上下文：文档与页面信息，解析时逐页构建。 */
export interface DocumentVariableContext {
  documentName: string
  now: Date
  pageCount: number
  pageName: string
  pageNumber: number
}

/** 文档变量定义：以 `$document.<name>` 作为绑定路径参与表达式求值。 */
export interface DocumentVariableDefinition {
  label: () => string
  name: string
  resolve: (context: DocumentVariableContext) => unknown
  type: DataSourceField['type']
}

/** 文档变量注册表：同名可重复注册，查找取最后注册的定义，注销后回退前一个。 */
class DocumentVariableRegistry {
  private readonly definitions = new Map<
    string,
    { definition: DocumentVariableDefinition }[]
  >()

  get(name: string): DocumentVariableDefinition | undefined {
    return this.definitions.get(name)?.at(-1)?.definition
  }

  list(): DocumentVariableDefinition[] {
    return [...this.definitions.keys()].flatMap((name) => {
      const definition = this.get(name)
      return definition ? [definition] : []
    })
  }

  register(definition: DocumentVariableDefinition): () => void {
    const registrations = this.definitions.get(definition.name) ?? []
    const registration = { definition }
    registrations.push(registration)
    this.definitions.set(definition.name, registrations)
    return () => {
      const index = registrations.indexOf(registration)
      if (index < 0) {
        return
      }
      registrations.splice(index, 1)
      if (registrations.length === 0) {
        this.definitions.delete(definition.name)
      }
    }
  }
}

/** 全局文档变量注册表，模块加载时已注册全部内置变量。 */
export const documentVariableRegistry = new DocumentVariableRegistry()

/** 内置文档变量：pageNumber / pageCount / now / documentName / pageName。 */
export const builtinDocumentVariables: readonly DocumentVariableDefinition[] = [
  {
    label: () => trans('designer.documentVariables.pageNumber'),
    name: 'pageNumber',
    resolve: (context) => context.pageNumber,
    type: 'number',
  },
  {
    label: () => trans('designer.documentVariables.pageCount'),
    name: 'pageCount',
    resolve: (context) => context.pageCount,
    type: 'number',
  },
  {
    label: () => trans('designer.documentVariables.now'),
    name: 'now',
    resolve: (context) => context.now,
    type: 'date',
  },
  {
    label: () => trans('designer.documentVariables.documentName'),
    name: 'documentName',
    resolve: (context) => context.documentName,
    type: 'string',
  },
  {
    label: () => trans('designer.documentVariables.pageName'),
    name: 'pageName',
    resolve: (context) => context.pageName,
    type: 'string',
  },
]

for (const definition of builtinDocumentVariables) {
  documentVariableRegistry.register(definition)
}

import { trans } from '@/locales/runtime'

import type { DataSourceField } from './types'

export interface DocumentVariableContext {
  documentName: string
  now: Date
  pageCount: number
  pageName: string
  pageNumber: number
}

export interface DocumentVariableDefinition {
  label: () => string
  name: string
  resolve: (context: DocumentVariableContext) => unknown
  type: DataSourceField['type']
}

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

export const documentVariableRegistry = new DocumentVariableRegistry()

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

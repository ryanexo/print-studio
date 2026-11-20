import type { DataContext } from './data-context'
import type { DocumentVariableContext } from './document-variables'
import type { ElementNode, PrintDocument } from './types'

import {
  createDataContext,
  elementWarningSource,
  mapBindingProps,
  resolveTemplateString,
  WarningCollector,
} from './data-context'
import { createId } from './document-model'
import { documentVariableRegistry } from './document-variables'

function createVariableContext(
  variables: DocumentVariableContext,
): DataContext {
  const values: Record<string, unknown> = {}
  for (const definition of documentVariableRegistry.list()) {
    Object.defineProperty(values, definition.name, {
      enumerable: true,
      get: () => definition.resolve(variables),
    })
  }
  return createDataContext({ $document: values })
}

export function createDocumentDataContext(
  input: Record<string, unknown>,
  variables?: DocumentVariableContext,
): DataContext {
  if (variables) {
    const context = createVariableContext(variables)
    return createDataContext({ ...input, ...context.root })
  }
  return {
    ...createDataContext(input),
    deferExpression(path, raw) {
      return isDocumentVariablePath(path) ? `{{ ${raw.trim()} }}` : undefined
    },
  }
}

function isDocumentVariablePath(path: string): boolean {
  return path.startsWith('$document.')
}

function mapNodeStrings(
  node: ElementNode,
  resolveString: (text: string) => unknown,
  warnings: WarningCollector,
  skipKeys?: ReadonlySet<string>,
): ElementNode {
  return warnings.scope(elementWarningSource(node), () => {
    return {
      ...node,
      props: mapBindingProps(node.props, resolveString, skipKeys) as Record<
        string,
        unknown
      >,
    }
  })
}

export function resolveDocumentVariableNode(
  node: ElementNode,
  variables: DocumentVariableContext,
  warnings: WarningCollector,
  skipKeys?: ReadonlySet<string>,
): ElementNode {
  const context = createVariableContext(variables)
  return mapNodeStrings(
    node,
    (text) =>
      resolveTemplateString(text, context, warnings, isDocumentVariablePath),
    warnings,
    skipKeys,
  )
}

function mapDocumentVariables(
  document: PrintDocument,
  resolveNode: (
    node: ElementNode,
    variables: DocumentVariableContext,
  ) => ElementNode,
  now: Date,
): PrintDocument {
  return {
    ...document,
    pages: document.pages.map((page, index) => {
      const variables: DocumentVariableContext = {
        documentName: document.name,
        now,
        pageCount: document.pages.length,
        pageName: page.name,
        pageNumber: index + 1,
      }
      return {
        ...page,
        elements: page.elements.map((node) => resolveNode(node, variables)),
      }
    }),
  }
}

export function resolveDocumentVariables(
  document: PrintDocument,
  warnings = new WarningCollector(),
  now = new Date(),
): PrintDocument {
  return mapDocumentVariables(
    document,
    (node, variables) => resolveDocumentVariableNode(node, variables, warnings),
    now,
  )
}

export function createDocumentBindingSession(input: Record<string, unknown>) {
  const context = createDocumentDataContext(input)
  const prefix = `\u0000${createId('binding')}:`
  const expressions: string[] = []
  const pattern = new RegExp(`${prefix}(\\d+)\u0000`, 'g')
  context.deferExpression = (path, raw) => {
    if (!isDocumentVariablePath(path)) {
      return undefined
    }
    const index = expressions.push(`{{ ${raw} }}`) - 1
    return `${prefix}${index}\u0000`
  }

  function resolveText(
    text: string,
    variableContext: DataContext,
    warnings: WarningCollector,
  ): unknown {
    const matches = [...text.matchAll(pattern)]
    function evaluate(index: string): unknown {
      return resolveTemplateString(
        expressions[Number(index)],
        variableContext,
        warnings,
      )
    }
    if (matches.length === 1 && matches[0][0] === text) {
      return evaluate(matches[0][1])
    }
    return text.replace(pattern, (_match, index: string) => {
      const value = evaluate(index)
      return value == null ? '' : String(value)
    })
  }

  function resolve(
    document: PrintDocument,
    warnings: WarningCollector,
  ): PrintDocument {
    return mapDocumentVariables(
      document,
      (node, variables) => {
        const variableContext = createVariableContext(variables)
        return mapNodeStrings(
          node,
          (text) => resolveText(text, variableContext, warnings),
          warnings,
        )
      },
      new Date(),
    )
  }

  return { context, resolve }
}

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

/** 以 `$document` 为根键创建上下文：每个变量经 getter 惰性求值，读取时才调用 resolve。 */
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

/**
 * 创建支持文档变量的打印数据上下文。
 *
 * - 传入 `variables`：文档变量立即求值并合入根数据。
 * - 未传入：`$document.*` 表达式在求值时保持原样，交由后续阶段处理。
 */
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

/** 解析节点的字符串属性并以告警定位来源，返回新节点副本。 */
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

/** 解析单个元素中的文档变量表达式：仅求值 `$document.*` 路径，其余绑定表达式保持原样。 */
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

/** 逐页构建文档变量上下文（页码、页数、当前时间等）并对页面元素应用 resolveNode。 */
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

/**
 * 解析文档中全部元素的文档变量表达式，返回新文档。
 *
 * @example
 * ```ts
 * const resolved = resolveDocumentVariables(document, new WarningCollector())
 * ```
 */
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

/**
 * 创建文档变量的两阶段绑定会话：第一阶段上下文把 `$document.*` 表达式替换为占位标记，
 * 使其余绑定先行求值；第二阶段 `resolve()` 在展开后的文档上逐页求值这些表达式并回填结果。
 */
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

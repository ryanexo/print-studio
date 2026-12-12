import type { ComputedRef } from 'vue'

import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'

import type { DataContext } from '../../core/data-context'
import type { ElementRegistry } from '../../core/element-registry'
import type { ElementNode, PageNode, RepeatGroup } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createRepeatGroupStore } from './repeat-group-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createTemplateStore } from './template-store'
import type { createViewStore } from './view-store'

import {
  createChildContext,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from '../../core/data-context'
import { buildSampleInput } from '../../core/data-source'
import {
  createDocumentDataContext,
  resolveDocumentVariableNode,
} from '../../core/document-variable-resolver'
import { elementRegistry } from '../../core/element-registry'
import { resolvePageExtensionNode } from '../../core/page-extensions'

/**
 * 画布渲染数据 store：把编辑作用域中的页面解析为可直接绘制的显示副本。
 *
 * 职责：
 * - `getPage(id)`：按 id 获取显示副本页面（元素已按预览设置解析）；
 * - `resolve(page, nodes, options)`：解析一批元素节点；`resetSize` 把高度归零（供自适应高度测量），`withData` 强制结合示例数据解析。
 *
 * 元素按视图设置 `previewWithData` 解析：开启时结合示例打印数据与循环区块集合求值绑定表达式；关闭时仅解析文档变量与元素的静态预览属性。
 * 经聚合入口装配依赖，通过 `store.canvas.*` 命名空间访问。
 *
 * @example
 * ```ts
 * const page = store.canvas.getPage(pageId)
 * const nodes = store.canvas.resolve(page, page.elements)
 * ```
 */
export function createCanvasStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  repeatGroup: Pick<ReturnType<typeof createRepeatGroupStore>, 'getByPage'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'pages'>
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    'isLocked' | 'isVisible'
  >
  template: Pick<ReturnType<typeof createTemplateStore>, 'editingId'>
  view: Pick<ReturnType<typeof createViewStore>, 'settings'>
}) {
  const elements = deps.elements ?? elementRegistry
  return defineStore('editor-canvas', () => {
    const elementRevision = ref(0)
    onScopeDispose(
      elements.subscribe(() => {
        elementRevision.value += 1
      }),
    )
    const resolvedNodes = new WeakMap<
      PageNode,
      WeakMap<ElementNode, ComputedRef<ElementNode>>
    >()

    /** 显示副本只派生自文档；绘制、命中和交互共享同一份几何。 */
    const pages = computed(() => {
      return deps.scope.pages.map((page) => {
        let pageNodes = resolvedNodes.get(page)
        if (!pageNodes) {
          pageNodes = new WeakMap()
          resolvedNodes.set(page, pageNodes)
        }
        const displayed = page.elements.map((node) => {
          let resolved = pageNodes.get(node)
          if (!resolved) {
            resolved = computed(() => resolveNodes(page, [node])[0])
            pageNodes.set(node, resolved)
          }
          return resolved.value
        })
        return { ...page, elements: displayed }
      })
    })

    const getPage = computed(() => {
      return function getPage(id: string): PageNode | undefined {
        return pages.value.find((page) => page.id === id)
      }
    })

    const resolve = computed(() => resolveNodes)

    /** 解析页面元素节点：按预览设置求值静态预览属性、文档变量、绑定表达式与循环区块上下文。 */
    function resolveNodes(
      page: PageNode,
      nodes: ElementNode[],
      options: { resetSize?: boolean; withData?: boolean } = {},
    ): ElementNode[] {
      void elementRevision.value
      const document = deps.document.data
      const withData = options.withData ?? deps.view.settings.previewWithData
      const variables = deps.template.editingId
        ? undefined
        : {
            documentName: document.name,
            now: new Date(),
            pageCount: document.pages.length,
            pageName: page.name,
            pageNumber:
              document.pages.findIndex((item) => item.id === page.id) + 1,
          }
      const warnings = new WarningCollector()
      const context = createDocumentDataContext(
        withData ? buildSampleInput(document) : {},
        variables,
      )
      context.elements = elements
      const groups = deps.repeatGroup.getByPage(page.id)
      const collections = new Map<string, unknown[]>()

      return nodes.map((source) => {
        let node = resolvePageExtensionNode(document, source, elements)
        const locked = deps.selection.isLocked(node)
        const visible = deps.selection.isVisible(node)
        if (locked !== node.locked || visible !== node.visible) {
          node = { ...node, locked, visible }
        }
        if (options.resetSize) {
          node = { ...node, height: 0 }
        }
        const preview = resolveStaticPreviewNode(node, elements)
        if (preview) {
          return preview
        }
        if (!withData) {
          const skipKeys = new Set(
            elements.get(node.type)?.previewExpressionKeys,
          )
          return variables
            ? resolveDocumentVariableNode(node, variables, warnings, skipKeys)
            : node
        }

        const renderContext = resolveRepeatGroupContext(
          node,
          context,
          groups,
          collections,
        )

        return resolveElementNode(node, renderContext, warnings, 'preview')
      })
    }

    return { getPage, resolve }
  })()
}

/** 解析元素定义的静态预览属性与测量尺寸；元素定义未提供预览解析时返回 `undefined`。 */
function resolveStaticPreviewNode(
  node: ElementNode,
  elements: ElementRegistry,
): ElementNode | undefined {
  const definition = elements.get(node.type)
  if (!definition?.resolvePreviewProps) {
    return undefined
  }

  const preview = {
    ...node,
    props: definition.resolvePreviewProps({ node, props: node.props }),
  }
  const size = definition.measureSize?.({
    mode: 'preview',
    node: preview,
    props: preview.props,
  })

  return { ...preview, ...size }
}

/** 命中循环区块成员元素时，为其提供集合首项所在的子数据上下文；无集合数据时沿用原上下文。 */
function resolveRepeatGroupContext(
  node: ElementNode,
  context: DataContext,
  groups: RepeatGroup[],
  collections: Map<string, unknown[]>,
): DataContext {
  const group = groups.find((item) => item.elementIds.includes(node.id))
  if (!group?.collection) {
    return context
  }

  let items = collections.get(group.id)
  if (!items) {
    const resolved = resolvePath(context, group.collection)
    items = Array.isArray(resolved) ? resolved : []
    collections.set(group.id, items)
  }
  if (items.length === 0) {
    return context
  }

  return createChildContext(context, {
    collectionPath: group.collection,
    index: 0,
    item: items[0],
  })
}

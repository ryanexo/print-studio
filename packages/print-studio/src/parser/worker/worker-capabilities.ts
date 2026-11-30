import type { ElementRegistry } from '../../core/element-registry'
import type { PrintDocument } from '../../core/types'

import { iterateElementContainers } from '../../core/document-model'
import {
  builtinDocumentVariables,
  documentVariableRegistry,
} from '../../core/document-variables'
import { elementRegistry } from '../../core/element-registry'
import { builtinElements } from '../../elements'

/** 内置元素定义的能力清单快照，用于比对当前注册表中的定义是否与内置实现一致。 */
const elementManifest = new Map(
  builtinElements.map((definition) => {
    return [
      definition.type,
      {
        canExpand: definition.worker?.canExpand,
        canPaginate: definition.canPaginate,
        definition,
        getLayoutBounds: definition.getLayoutBounds,
        html: definition.worker?.html,
        measureSize: definition.measureSize,
        overflow: definition.overflow,
        paginate: definition.paginate,
        resolveBindings: definition.resolveBindings,
        toHtml: definition.toHtml,
        worker: definition.worker,
      },
    ]
  }),
)
/** 内置文档变量定义的能力清单快照，用于比对当前注册表中的定义是否与内置实现一致。 */
const variableManifest = builtinDocumentVariables.map((definition) => {
  return { definition, resolve: definition.resolve }
})

/**
 * 探测文档能否分发到 worker 渲染：逐元素比对当前注册表与内置实现的能力
 * （HTML 输出、尺寸测量、分页、绑定解析、worker 标记），任何自定义替换
 * 都会使探测失败。
 *
 * @param document - 待探测的打印文档。
 * @param expand - 文档是否需要展开打印数据；为 `true` 时额外检查每个元素的 `canExpand`。
 * @param elements - 元素注册表；缺省为全局注册表。
 * @returns `expand` 表示数据展开与分页准备能否在 worker 执行；`html` 表示完整 HTML 输出能否在 worker 执行。
 */
export function getWorkerCapabilities(
  document: PrintDocument,
  expand: boolean,
  elements: ElementRegistry = elementRegistry,
): { expand: boolean; html: boolean } {
  const variables = documentVariableRegistry.list()
  if (
    variables.length !== variableManifest.length ||
    variableManifest.some(
      ({ definition, resolve }, index) =>
        variables[index] !== definition || definition.resolve !== resolve,
    )
  ) {
    return { expand: false, html: false }
  }

  let html = true
  for (const page of iterateElementContainers(document)) {
    for (const node of page.elements) {
      const definition = elements.get(node.type)
      const manifest = elementManifest.get(node.type)
      if (
        !definition ||
        !manifest ||
        (expand && definition.getLayoutBounds !== manifest.getLayoutBounds) ||
        definition.measureSize !== manifest.measureSize ||
        definition.paginate !== manifest.paginate ||
        definition.canPaginate !== manifest.canPaginate ||
        definition.overflow !== manifest.overflow ||
        definition.resolveBindings !== manifest.resolveBindings ||
        definition.toHtml !== manifest.toHtml ||
        definition.worker !== manifest.worker ||
        !definition.worker ||
        definition.worker.canExpand !== manifest.canExpand ||
        definition.worker.html !== manifest.html ||
        (expand && !definition.worker.canExpand(node))
      ) {
        return { expand: false, html: false }
      }
      html &&= definition.worker.html
    }
  }
  return { expand: true, html }
}

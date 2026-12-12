import type { ElementRegistry } from './element-registry'
import type {
  ElementNode,
  InspectorBinding,
  InspectorField,
  InspectorSection,
  PrintDocument,
} from './types'

import { containsExpression, isPlainObject } from './data-context'
import { getPageExtensionContext } from './page-extensions'

/** 判断批量或工具选项是否应忽略空值；显式声明的继承操作可清除独立配置。 */
export function ignoresEmptyInspectorValue(
  field: InspectorField,
  value: unknown,
): boolean {
  if (field.type === 'number' || (value !== undefined && value !== null)) {
    return false
  }
  const inheritance = field.iconChoiceInheritance
  return !(
    field.type === 'iconChoice' &&
    inheritance &&
    inheritance.value === value
  )
}

/** 受管承载元素的属性面板分区：用能力声明字段替换各分区中同 key 的字段；非承载元素原样返回。 */
export function getContextInspectorSections(
  sections: InspectorSection[],
  document: PrintDocument,
  node: ElementNode,
  registry: ElementRegistry,
): InspectorSection[] {
  const context = getPageExtensionContext(document, node, registry)
  const fields = context?.capability.targetInspectorFields?.(context.purpose)
  if (!fields) {
    return sections
  }
  return sections.map((section) => {
    return {
      ...section,
      fields: section.fields.flatMap((field) => {
        return fields.filter((replacement) => replacement.key === field.key)
      }),
    }
  })
}

/** 字段可覆盖分区的高级标记。 */
export function isAdvancedInspectorField(
  field: InspectorField,
  section: InspectorSection,
): boolean {
  return field.advanced ?? section.advanced ?? false
}

/** 属性面板可见分区：在常规过滤的基础上隐藏高级字段。 */
export function getPanelInspectorSections(
  sections: InspectorSection[],
  node: ElementNode,
): InspectorSection[] {
  return getVisibleInspectorSections(sections, node, { includeAdvanced: false })
}

/** 批量编辑面板分区：仅保留声明了 `batchEditable` 的字段，并按常规规则过滤可见性。 */
export function getBatchInspectorSections(
  sections: InspectorSection[],
  node: ElementNode,
): InspectorSection[] {
  return getVisibleInspectorSections(
    sections.map((section) => {
      return {
        ...section,
        fields: section.fields.filter((field) => field.batchEditable),
      }
    }),
    node,
  )
}

/**
 * 按可见性规则过滤属性面板分区：剔除 `showIf` 不满足的字段与过滤后为空的分区；
 * `options.includeAdvanced` 为 `false` 时同时剔除高级字段，缺省保留。
 */
export function getVisibleInspectorSections(
  sections: InspectorSection[],
  node: ElementNode,
  options: { includeAdvanced?: boolean } = {},
): InspectorSection[] {
  return sections
    .map((section) => {
      return {
        ...section,
        fields: section.fields.filter((field) => {
          return (
            (options.includeAdvanced !== false ||
              !isAdvancedInspectorField(field, section)) &&
            (field.showIf?.(node.props) ?? true)
          )
        }),
      }
    })
    .filter((section) => {
      return section.fields.length > 0
    })
}

/** 读取字段的当前值：字段声明了 `value` 读写器时经其读取，否则按 key（支持点路径）从 `node.props` 读取。 */
export function readInspectorValue(
  node: ElementNode,
  field: InspectorField,
): unknown {
  return field.value
    ? field.value.get(node)
    : getPropsPath(node.props, field.key)
}

/* ------------------------------------------------------------------ */
/* 点路径属性读写：字段 key 支持 'a.b' 形式访问嵌套 props（如 pagination.crossPage） */
/* ------------------------------------------------------------------ */

/** 按点路径（`'a.b'`）读取嵌套属性值；中间层级缺失时返回 `undefined`。 */
export function getPropsPath(
  props: Record<string, unknown>,
  key: string,
): unknown {
  if (!key.includes('.')) {
    return props[key]
  }
  let current: unknown = props
  for (const segment of key.split('.')) {
    if (!isPlainObject(current)) {
      return undefined
    }
    current = current[segment]
  }
  return current
}

/**
 * 点路径写入：返回以首段键为根的更新补丁（供 updateProps 浅合并使用），
 * 中间层级不存在时自动补齐对象框架。
 */
export function writePropsPatch(
  props: Record<string, unknown>,
  key: string,
  value: unknown,
): Record<string, unknown> {
  if (!key.includes('.')) {
    return { [key]: value }
  }
  const segments = key.split('.')
  const rootKey = segments[0]
  const root = isPlainObject(props[rootKey]) ? { ...props[rootKey] } : {}
  let current = root
  for (let i = 1; i < segments.length - 1; i++) {
    const segment = segments[i]
    const next = isPlainObject(current[segment]) ? { ...current[segment] } : {}
    current[segment] = next
    current = next
  }
  current[segments[segments.length - 1]] = value
  return { [rootKey]: root }
}

/**
 * 文本类字段声明了可追加的表达式绑定时，使用变量文本输入：
 * 变量以原子节点内嵌于文本，替代整体「绑定」按钮。
 */
export function usesVariableText(field: InspectorField): boolean {
  return (
    (field.type === 'string' || field.type === 'textarea') &&
    Boolean(field.binding?.appendable)
  )
}

/**
 * 表达式绑定的 {@link InspectorBinding} 实现：字段值内嵌 `{{ path }}` 表达式。
 * `isBound` 检测是否含表达式，`readPaths` 提取去重后的路径，
 * `write` 支持 `'replace'`（整值替换）与 `'append'`（按选区插入）两种写入模式。
 */
export const expressionBinding: Required<
  Pick<InspectorBinding, 'isBound' | 'read' | 'readPaths' | 'write'>
> = {
  isBound(node, field) {
    return containsExpression(readInspectorValue(node, field))
  },
  read(node, field) {
    return expressionBinding.readPaths(node, field)[0] ?? ''
  },
  readPaths(node, field) {
    const value = readInspectorValue(node, field)
    if (typeof value !== 'string') {
      return []
    }
    const paths = [...value.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(
      (match) => {
        return match[1].split('|')[0].trim()
      },
    )
    return [...new Set(paths)]
  },
  write(node, field, path, mode, selection) {
    const current = readInspectorValue(node, field)
    const content = typeof current === 'string' ? current : ''
    let value = `{{ ${path} }}`
    if (mode === 'append') {
      const start = Math.max(
        0,
        Math.min(selection?.start ?? content.length, content.length),
      )
      const end = Math.max(
        start,
        Math.min(selection?.end ?? start, content.length),
      )
      value = `${content.slice(0, start)}${value}${content.slice(end)}`
    }
    if (field.value) {
      return field.value.set(node, value)
    }
    return {
      props: {
        ...node.props,
        ...writePropsPatch(node.props, field.key, value),
      },
    }
  },
}

/**
 * 属性绑定策略：读写 node.bindings 中的路径。
 * bindingKey 缺省取 field.key；当绑定目标与字段 key 不一致时显式指定
 * （如表格「列定义」字段绑定的实际是 bindings.rows）。
 */
export function propertyBinding(
  mode: 'collection' | 'field',
  bindingKey?: string,
): InspectorBinding {
  return {
    isBound(node, field) {
      return Boolean(node.bindings?.[bindingKey ?? field.key])
    },
    mode,
    read(node, field) {
      return node.bindings?.[bindingKey ?? field.key] ?? ''
    },
    write(node, field, path) {
      const key = bindingKey ?? field.key
      return { bindings: { ...node.bindings, [key]: path } }
    },
  }
}

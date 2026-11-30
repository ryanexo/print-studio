import type { InspectorSection } from '../../../core/types'

/** 元素设置中基础分组的内部标识。 */
export const BASIC_TAB_VALUE = '__basic__'

/** 返回区块在元素设置中的分组名称。 */
export function inspectorSectionGroupName(section: InspectorSection): string {
  return section.tab ?? section.title
}

/**
 * 按设置标签归组，保留区块原有顺序。
 *
 * @param sections - 元素定义的属性区块。
 * @returns 以标签名称和区块列表表示的分组。
 *
 * @example
 * ```ts
 * const groups = groupInspectorSections(definition.inspectorSections)
 * ```
 */
export function groupInspectorSections(sections: InspectorSection[]) {
  const groups = new Map<string, InspectorSection[]>()
  for (const section of sections) {
    const name = inspectorSectionGroupName(section)
    const group = groups.get(name) ?? []
    group.push(section)
    groups.set(name, group)
  }

  return [...groups].map(([name, groupSections]) => {
    return { name, sections: groupSections }
  })
}

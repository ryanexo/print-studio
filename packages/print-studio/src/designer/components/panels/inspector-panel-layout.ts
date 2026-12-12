import type {
  ElementNode,
  InspectorField,
  InspectorSection,
} from '../../../core/types'

import {
  getVisibleInspectorSections,
  isAdvancedInspectorField,
} from '../../../core/inspector'

/** 侧栏卡片定位到源分区，而非可能重复或随语言变化的标题。 */
type InspectorPanelSection = InspectorSection & { sourceIndex: number }

/** 按元素声明投影主任务与更多属性；字段对象沿用完整设置的定义。 */
export function planInspectorPanel(
  sections: InspectorSection[],
  node: ElementNode,
): {
  primary: InspectorPanelSection[]
  secondary: InspectorPanelSection[]
} {
  const primary: InspectorPanelSection[] = []
  const secondary: InspectorPanelSection[] = []
  const groups = new Map<string, InspectorPanelSection>()
  for (const [sourceIndex, source] of sections.entries()) {
    const [section] = getVisibleInspectorSections([source], node)
    if (!section) {
      continue
    }

    const primaryKeys = new Set(section.panel?.primary)
    const primaryFields = [...primaryKeys].flatMap((key) =>
      section.fields.filter((field) => field.key === key),
    )
    if (primaryFields.length) {
      primary.push({
        ...section,
        fields: primaryFields,
        sourceIndex,
        title: section.panel?.title ?? section.title,
      })
    }

    const fields = section.fields.filter(
      (field) =>
        !primaryKeys.has(field.key) &&
        !isAdvancedInspectorField(field, section),
    )
    if (!fields.length) {
      continue
    }

    const group = section.panel?.secondary
    const existing = group && groups.get(group.id)
    if (existing) {
      existing.fields.push(...fields)
      continue
    }

    const card = {
      ...section,
      fields,
      sourceIndex,
      title: group?.title ?? section.title,
    }
    if (group) {
      groups.set(group.id, card)
    }
    secondary.push(card)
  }
  return { primary, secondary }
}

/** 只有独立字段可替换为快捷开关，保留绑定、继承和复合控件。 */
export function getPanelToggle(
  field: InspectorField,
): InspectorField['panelToggle'] {
  if (
    field.presentation ||
    field.bindable ||
    field.binding ||
    field.iconChoiceInheritance
  ) {
    return undefined
  }
  return field.panelToggle
}

/** 短、独立的控件可并排；绑定、复合控件与长字段跨整行。 */
export function isCompactPanelField(field: InspectorField): boolean {
  return (
    !field.presentation &&
    !field.bindable &&
    !field.binding &&
    (Boolean(getPanelToggle(field)) ||
      (field.type === 'select' && field.panelCompact === true) ||
      ['boolean', 'color', 'number', 'opacity'].includes(field.type))
  )
}

import type { InspectorField } from '../../../core/types'

/** 仅将由独立图标构成、没有额外编辑控件的选择器排入紧凑行。 */
export function isCompactIconChoice(field: InspectorField): boolean {
  return (
    field.type === 'iconChoice' &&
    !field.presentation &&
    !field.bindable &&
    !field.binding &&
    !field.iconChoiceInheritance &&
    !field.controlProps?.showLabels &&
    Boolean(
      field.options?.length && field.options.every((option) => option.icon),
    )
  )
}

/** 合并相邻同类字段，未声明类别的字段独占一组；保留字段原序。 */
export function groupAdjacentInspectorFields(
  fields: InspectorField[],
  getKind: (field: InspectorField) => string | undefined,
): InspectorField[][] {
  const groups: InspectorField[][] = []
  let previousKind: string | undefined
  for (const field of fields) {
    const kind = getKind(field)
    const previous = groups.at(-1)
    if (previous && kind && kind === previousKind) {
      previous.push(field)
    } else {
      groups.push([field])
    }
    previousKind = kind
  }
  return groups
}

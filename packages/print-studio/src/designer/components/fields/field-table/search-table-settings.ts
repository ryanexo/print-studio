import type { InspectorControlSearch } from '../../forms/inspector-schema'

import { asTableProps } from '../../../../elements/table/table-style'
import { trans } from '../../../../locales/runtime'
import { heightLabels, mediaPageTitle, mediaSections } from './media-sections'

/** 搜索表格结构中的列设置及当前媒体类型的可编辑字段。 */
export const searchTableSettings: InspectorControlSearch = (
  field,
  node,
  elements,
  matches,
) => {
  if (field.controlProps?.tableMode !== 'structure') {
    return undefined
  }
  const { columns } = asTableProps(node.props)
  const results: NonNullable<ReturnType<InspectorControlSearch>> = []
  for (const [index, col] of columns.entries()) {
    const column = String(index)
    const label = `${trans('designer.tableStructure.columnLabel', { number: index + 1 })} ${col.title}`
    if (
      matches(String(col.title ?? '')) ||
      matches(trans('designer.tableStructure.columnSection'))
    ) {
      results.push({ label, path: ['column', column] })
    }
    const display = col.display
    if (!display || col.rowNumber) {
      continue
    }
    const title = mediaPageTitle(elements, display)
    if (matches(title)) {
      results.push({ label: `${label} › ${title}`, path: ['media', column] })
      continue
    }
    const fields = [
      { key: 'heightMm', label: trans(heightLabels[display.type]) },
      display.type === 'image'
        ? { key: 'widthMm', label: trans('designer.fieldTable.imageWidth') }
        : {
            key: 'minModuleMm',
            label: trans('designer.fieldTable.minModuleWidth'),
          },
      ...mediaSections(elements, display).flatMap((section) => section.fields),
    ]
    for (const entry of fields.filter((entry) => matches(entry.label))) {
      results.push({
        label: `${label} › ${title} › ${entry.label}`,
        path: ['media', column, entry.key],
      })
    }
  }
  return results
}

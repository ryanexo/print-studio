import type { ElementNode, PrintDocument } from '@/core/types'

import { cloneElement, createId, createTemplate } from '@/core/document-model'
import { trans } from '@/locales/runtime'

import type { TableProps } from './table-style'

import { defaultTablePagination, normalizeTableProps } from './table-style'

/** 清单只保存版面几何；内容、结构与样式实时继承所属表格。 */
export function resolveTableContinuation(
  source: ElementNode,
  target: ElementNode,
): ElementNode {
  const props = normalizeTableProps(source.props) as unknown as TableProps
  const layout = normalizeTableProps(target.props) as unknown as TableProps
  return {
    ...target,
    bindings: source.bindings ? { ...source.bindings } : undefined,
    props: {
      ...props,
      boxHeightMm: target.height,
      columns: props.columns.map((column, index) => {
        return {
          ...column,
          width: layout.columns[index]?.width ?? column.width,
          widthMode: layout.columns[index]?.widthMode ?? column.widthMode,
        }
      }),
      heightMode: 'auto',
      overflow: {
        ...props.overflow,
        elementId: '',
        enabled: false,
        templateId: '',
      },
      pagination: {
        ...defaultTablePagination(),
        fillEmptyRows: layout.pagination.fillEmptyRows,
      },
    },
  }
}

export function reconcileTableContinuation(
  document: PrintDocument,
  node: ElementNode,
): void {
  const props = normalizeTableProps(node.props) as unknown as TableProps
  const settings = props.overflow
  if (!settings.enabled) {
    node.props.overflow = { ...settings, elementId: '', templateId: '' }
    return
  }
  if (document.templates?.some((item) => item.id === settings.templateId)) {
    return
  }
  const template = createTemplate(
    trans('designer.continuationLayout.defaultName'),
    {
      height: 297,
      margins: { bottom: 20, left: 15, right: 15, top: 25 },
      width: 210,
    },
  )
  const target = cloneElement(node)
  Object.assign(target, {
    height: 252,
    id: createId('el'),
    rotation: 0,
    visible: true,
    width: 180,
    x: 15,
    y: 25,
  })
  const resolved = resolveTableContinuation(node, target)
  resolved.bindings = undefined
  template.page.elements = [resolved]
  template.owner = { elementId: node.id, purpose: 'overflow' }
  template.requiredElements = [{ elementId: target.id, type: target.type }]
  document.templates ??= []
  document.templates.push(template)
  node.props.overflow = {
    ...settings,
    elementId: target.id,
    templateId: template.id,
  }
}

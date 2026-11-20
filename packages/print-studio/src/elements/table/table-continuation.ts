import type { ElementNode, PrintDocument } from '@/core/types'

import { isPlainObject } from '@/core/data-context'
import { cloneElement, createId, createTemplate } from '@/core/document-model'
import { getPropsPath, writePropsPatch } from '@/core/inspector'
import { trans } from '@/locales/runtime'

import type { TableProps } from './table-style'

import { defaultTablePagination, normalizeTableProps } from './table-style'

export const CONTINUATION_PRESENTATION_KEYS: ReadonlySet<string> = new Set([
  'background',
  'bodyAlign',
  'bodyBold',
  'bodyVAlign',
  'bodyWrap',
  'borders',
  'borders.headerBottom',
  'color',
  'fontFamily',
  'fontSize',
  'headerAlign',
  'headerBackground',
  'headerBold',
  'headerBorders',
  'headerColor',
  'headerFontFamily',
  'headerFontSize',
  'headerHeightMm',
  'headerHeightMode',
  'headerPaddingMm',
  'headerVAlign',
  'headerVisible',
  'headerWrap',
  'minRowHeightMm',
  'padding',
  'pagination.fillEmptyRows',
  'pagination.fixedRows',
  'pagination.positionMode',
  'pagination.repeatHeader',
  'pagination.rowsPerPage',
  'stripe',
  'stripeColor',
  'summary.borders',
  'summary.enabled',
  'summary.position',
  'summary.scope',
  'summary.style.align',
  'summary.style.background',
  'summary.style.bold',
  'summary.style.color',
  'summary.style.fontFamily',
  'summary.style.fontSize',
  'summary.style.paddingMm',
  'summary.style.vAlign',
  'summary.style.wrap',
])

export function updateTableContinuationPresentation(
  props: Record<string, unknown>,
  fieldKey: string,
  nextProps: Record<string, unknown>,
): Record<string, unknown> {
  const overrides = isPlainObject(props.continuationOverrides)
    ? { ...props.continuationOverrides }
    : {}
  const updatedValue = getPropsPath(nextProps, fieldKey)

  if (
    updatedValue === undefined &&
    [
      'headerBold',
      'headerBorders',
      'headerFontFamily',
      'headerFontSize',
      'headerPaddingMm',
    ].includes(fieldKey)
  ) {
    overrides[fieldKey] = null
  } else {
    overrides[fieldKey] = updatedValue
  }

  if (fieldKey === 'pagination.fixedRows') {
    overrides['pagination.rowsPerPage'] = getPropsPath(
      nextProps,
      'pagination.rowsPerPage',
    )
  }

  return { ...nextProps, continuationOverrides: overrides }
}

/** 清单继承内容和结构，仅保存显式调整过的呈现设置。 */
export function resolveTableContinuation(
  source: ElementNode,
  target: ElementNode,
): ElementNode {
  const props = normalizeTableProps(source.props) as unknown as TableProps
  const layout = normalizeTableProps(target.props) as unknown as TableProps
  const overrides = isPlainObject(target.props.continuationOverrides)
    ? target.props.continuationOverrides
    : {}

  let presentation: Record<string, unknown> = {
    ...props,
    pagination: defaultTablePagination(),
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (CONTINUATION_PRESENTATION_KEYS.has(key)) {
      presentation = {
        ...presentation,
        ...writePropsPatch(presentation, key, value),
      }
    }
  }

  const pagination = normalizeTableProps(presentation)
    .pagination as TableProps['pagination']

  return {
    ...target,
    bindings: source.bindings ? { ...source.bindings } : undefined,
    props: {
      ...presentation,
      boxHeightMm: target.height,
      columns: props.columns.map((column, index) => {
        return {
          ...column,
          width: layout.columns[index]?.width ?? column.width,
          widthMode: layout.columns[index]?.widthMode ?? column.widthMode,
        }
      }),
      continuationOverrides: overrides,
      heightMode: 'auto',
      overflow: {
        ...props.overflow,
        elementId: '',
        enabled: false,
        templateId: '',
      },
      pagination: {
        ...defaultTablePagination(),
        ...pagination,
        crossPage: true,
        fillEmptyRows: Object.hasOwn(overrides, 'pagination.fillEmptyRows')
          ? pagination.fillEmptyRows
          : layout.pagination.fillEmptyRows,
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

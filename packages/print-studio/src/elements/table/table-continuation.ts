import type { ElementNode, PrintDocument } from '../../core/types'
import type { TableProps } from './table-style'

import { isPlainObject } from '../../core/data-context'
import {
  cloneElement,
  createId,
  createTemplate,
} from '../../core/document-model'
import { getPropsPath, writePropsPatch } from '../../core/inspector'
import { trans } from '../../locales/runtime'
import { defaultTablePagination, normalizeTableProps } from './table-style'

/**
 * 延续页表格可独立覆盖的呈现类属性键：源表样式同步到延续页时，
 * 仅这些键中显式调整过的值（continuationOverrides）保持独立，其余跟随源表。
 */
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
  'wrapMode',
])

/**
 * 把延续页表格属性面板的一次编辑登记到呈现覆盖缓存（continuationOverrides），
 * 返回携带该覆盖的 props。继承类字段被清除时登记 `null` 以表示恢复继承，
 * 固定行数开关联动登记每页行数。
 */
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
      'summary.style.paddingMm',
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

/**
 * 由源表格生成延续页上的承接表格节点：整体继承源表的列定义、绑定与呈现样式，
 * 仅保留显式调整过的呈现覆盖（continuationOverrides）；列宽沿用承接页现有值，
 * 清空溢出引用并强制 auto 高度与跨页。
 */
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

/**
 * 校正表格的溢出承接资源（pageExtensions.reconcile 钩子）：
 * 未启用承接时清空引用；模板仍存在时保持现状；
 * 模板缺失时按当前表格重建延续页模板与承接元素并回写 overflow 引用。
 */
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

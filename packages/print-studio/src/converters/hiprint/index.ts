import type {
  DataSource,
  DataSourceField,
  ElementNode,
  PageNode,
  PageTemplate,
  PrintDocument,
  SchemaFieldType,
} from '../../core/types'

import { splitPath } from '../../core/data-context'
import { isValidSourceKey } from '../../core/data-source'
import {
  createElement,
  createPage,
  createTemplate,
  DOCUMENT_VERSION,
  NO_TEMPLATE_ID,
} from '../../core/document-model'
import { DesignerException } from '../../core/errors'
import { MM_PER_PT, ptToMm } from '../../core/units'
import { createBuiltinElementRegistry } from '../../elements'
import { trans } from '../../locales/runtime'

/**
 * hiprint 元素类型定义（JSON 兼容）。
 *
 * 对应模板中 `printElementType` 的内容，或通过 {@link HiprintConversionOptions.types}
 * 传入的 provider 定义；字段值保持原始 JSON 结构，由各类型适配器按需读取。
 */
export interface HiprintElementType extends Record<string, unknown> {
  /** 表格列定义。 */
  columns?: unknown
  /** 数据绑定字段名。 */
  field?: unknown
  /** 类型标识，如 `defaultModule.text` 或自定义 provider 的 tid。 */
  tid?: unknown
  /** 元素标题；未绑定字段时作为静态文本内容。 */
  title?: unknown
  /** hiprint 元素类型名，如 `'text'`、`'table'`，决定使用哪个类型适配器。 */
  type?: unknown
}

/** 单条转换提示，描述源模板中未完整转换的部分。 */
export interface HiprintConversionWarning {
  /** 提示分类机器码，如 `'table-layout'`。 */
  code: string
  /** 面向使用者的说明文案。 */
  message: string
  /** 源模板中的位置路径，如 `panels[0].printElements[2]`。 */
  path: string
}

/** hiprint 模板转换选项。 */
export interface HiprintConversionOptions {
  /** 转换后文档的名称；缺省使用内置的导入默认名。 */
  name?: string
  /** 按 tid 索引的自定义类型定义；`getJsonTid()` 模板省略 `printElementType` 时据此还原类型。 */
  types?: Record<string, HiprintElementType>
}

/** 转换结果：设计器文档与转换提示列表。 */
export interface HiprintConversionResult {
  /** 转换生成的设计器文档。 */
  document: PrintDocument
  /** 未完整转换部分的提示列表。 */
  warnings: HiprintConversionWarning[]
}

type RecordValue = Record<string, unknown>
type ElementAdapter = (context: ElementContext) => ElementNode

/** 单个 hiprint 元素的转换上下文，由类型适配器消费。 */
interface ElementContext {
  collectField: (
    path: string,
    type: SchemaFieldType,
    sourcePath: string,
  ) => void
  options: RecordValue
  path: string
  sourceType: string
  type: HiprintElementType
  warn: (code: string, path: string, message: string) => void
}

/** hiprint 内置类型（`defaultModule.` 前缀）到设计器元素类型的映射。 */
const builtinTypes: Record<string, string> = {
  barcode: 'barcode',
  customText: 'text',
  emptyTable: 'table',
  hline: 'hline',
  html: 'html',
  image: 'image',
  longText: 'longText',
  oval: 'oval',
  qrcode: 'qrcode',
  rect: 'rect',
  table: 'table',
  text: 'text',
  vline: 'vline',
}
const registry = createBuiltinElementRegistry()

function record(value: unknown): RecordValue {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as RecordValue
  }
  return {}
}

function ownValue<T>(
  values: Record<string, T> | undefined,
  key: string,
): T | undefined {
  if (values && Object.hasOwn(values, key)) {
    return values[key]
  }
  return undefined
}

function numberValue(value: unknown, fallback: number): number {
  if (
    typeof value !== 'number' &&
    (typeof value !== 'string' || !value.trim())
  ) {
    return fallback
  }
  const result = Number(value)
  return Number.isFinite(result) ? result : fallback
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function binding(context: ElementContext): string {
  return (
    stringValue(context.options.field).trim() ||
    stringValue(context.type.field).trim()
  )
}

function expression(path: string): string {
  return `{{ ${path} }}`
}

function valueOf(context: ElementContext): string {
  const field = binding(context)
  return field
    ? expression(field)
    : stringValue(
        context.options.title || context.type.title || context.type.data,
      )
}

/** 从 options 读取元素位置与尺寸（pt 转 mm），生成元素几何属性。 */
function geometry(
  context: ElementContext,
): Pick<
  ElementNode,
  'height' | 'locked' | 'name' | 'rotation' | 'width' | 'x' | 'y'
> {
  const options = context.options
  const width = Math.max(0.01, ptToMm(numberValue(options.width, 100)))
  const height = Math.max(0.01, ptToMm(numberValue(options.height, 20)))
  return {
    height,
    locked: options.draggable === false,
    name: stringValue(options.title || context.type.title, context.sourceType),
    rotation: numberValue(options.rotate, 0),
    width,
    x: ptToMm(numberValue(options.left, 0)),
    y: ptToMm(numberValue(options.top, 0)),
  }
}

/** 按适配结果创建设计器元素；有字段绑定时登记数据源字段。 */
function createNode(
  context: ElementContext,
  type: string,
  props: RecordValue,
  fieldType: SchemaFieldType = 'string',
): ElementNode {
  const field = binding(context)
  if (field) {
    context.collectField(field, fieldType, context.path)
  }
  const box = geometry(context)
  const node = createElement(type, { ...box, props }, registry)
  // Keep the source design box; table measurement may grow it during creation.
  node.height = box.height
  return node
}

/** 文本元素适配：拼接字段绑定或静态标题，映射字体、颜色等样式属性。 */
function text(context: ElementContext): ElementNode {
  const o = context.options
  const field = binding(context)
  const title = stringValue(o.title || context.type.title || context.type.data)
  const label = field && !o.hideTitle && title ? `${title}：` : ''
  const fontSize = Math.max(1, numberValue(o.fontSize, 10.5))
  const props: RecordValue = {
    fontSize,
    text: field ? label + expression(field) : title,
  }
  for (const key of [
    'fontFamily',
    'fontWeight',
    'fontStyle',
    'color',
    'textAlign',
    'textDecoration',
  ]) {
    if (typeof o[key] === 'string') {
      props[key] = o[key]
    }
  }
  if (typeof o.backgroundColor === 'string') {
    props.background = o.backgroundColor
  }
  if (typeof o.textContentVerticalAlign === 'string') {
    props.verticalAlign = o.textContentVerticalAlign
  }
  const lineHeight = numberValue(o.lineHeight, 0)
  if (lineHeight > 0) {
    props.lineHeight = lineHeight / fontSize
  }
  if (o.letterSpacing !== undefined) {
    props.letterSpacing = numberValue(o.letterSpacing, 0)
  }
  if (context.sourceType === 'longText') {
    context.warn(
      'long-text-pagination',
      context.path,
      trans('core.hiprint.longTextPagination'),
    )
  }
  return createNode(context, 'text', props)
}

/** 条码 / 二维码元素适配：映射取值、颜色与格式，渲染差异生成提示。 */
function code(
  context: ElementContext,
  type: 'barcode' | 'qrcode',
): ElementNode {
  const o = context.options
  const props: RecordValue = { value: valueOf(context) }
  if (o.color || o.barColor) {
    props.color = stringValue(o.color || o.barColor, '#000000')
  }
  if (type === 'barcode') {
    props.displayValue = !o.hideTitle
    const format = stringValue(o.barcodeMode || o.barcodeType)
    if (format) {
      props.format = format.toUpperCase()
    }
    context.warn(
      'barcode-rendering',
      context.path,
      trans('core.hiprint.barcodeRendering'),
    )
  } else if (!o.hideTitle) {
    context.warn(
      'qrcode-label',
      context.path,
      trans('core.hiprint.qrCodeLabel'),
    )
  }
  return createNode(context, type, props)
}

/** 图片元素适配：图片地址取字段绑定或静态 src。 */
function image(context: ElementContext): ElementNode {
  const field = binding(context)
  return createNode(context, 'image', {
    fit: stringValue(context.options.fit, 'contain'),
    src: field
      ? expression(field)
      : stringValue(context.options.src || context.type.data),
  })
}

/** 矩形 / 椭圆元素适配：映射边框颜色、宽度与线型。 */
function shape(context: ElementContext, type: 'ellipse' | 'rect'): ElementNode {
  const o = context.options
  const props: RecordValue = {
    fill: 'transparent',
    stroke: stringValue(o.borderColor, '#000000'),
    strokeWidth: ptToMm(0.75),
  }
  if (o.borderStyle === 'dotted' || o.borderStyle === 'dashed') {
    props.dash = o.borderStyle
  }
  if (o.borderWidth !== undefined) {
    props.strokeWidth = ptToMm(numberValue(o.borderWidth, 0.75))
  }
  return createNode(context, type, props)
}

/** 横线 / 竖线元素适配：按方向生成线段端点；旋转线段生成提示。 */
function line(context: ElementContext, vertical: boolean): ElementNode {
  const o = context.options
  const g = geometry(context)
  const { x, y } = g
  const length = vertical ? g.height : g.width
  const props: RecordValue = {
    color: stringValue(o.borderColor, '#000000'),
    strokeWidth: ptToMm(numberValue(o.borderWidth, 0.75)),
  }
  if (o.borderStyle === 'dotted' || o.borderStyle === 'dashed') {
    props.dash = o.borderStyle
  }
  const node = createNode(context, 'line', props)
  node.points = vertical
    ? [
        { x, y },
        { x, y: y + length },
      ]
    : [
        { x, y },
        { x: x + length, y },
      ]
  node.x = x
  node.y = y
  node.width = vertical ? 0 : length
  node.height = vertical ? length : 0
  if (node.rotation) {
    context.warn(
      'line-rotation',
      context.path,
      trans('core.hiprint.lineRotation'),
    )
    node.rotation = 0
  }
  return node
}

/** 表头网格中的单元格：源定义与展开后的行列跨度。 */
interface HeaderCell {
  col: number
  colspan: number
  row: number
  rowspan: number
  source: RecordValue
}

// Bound the grid before expanding user-controlled spans.
const maxHeaderRows = 128
const maxHeaderColumns = 256

/** 解析表格多级表头为对齐网格；结构非法或超出边界时返回 undefined。 */
function readTableHeader(rows: unknown[]): HeaderCell[][] | undefined {
  if (rows.length > maxHeaderRows) {
    return undefined
  }

  const grid: HeaderCell[][] = rows.map(() => [])
  for (const [row, rawRow] of rows.entries()) {
    if (!Array.isArray(rawRow)) {
      return undefined
    }
    let col = 0
    for (const rawCell of rawRow) {
      while (grid[row][col]) {
        col++
      }
      const source = record(rawCell)
      const rowspan = numberValue(source.rowspan, 1)
      const colspan = numberValue(source.colspan, 1)
      if (
        !Number.isInteger(rowspan) ||
        !Number.isInteger(colspan) ||
        rowspan < 1 ||
        colspan < 1 ||
        row + rowspan > rows.length ||
        col + colspan > maxHeaderColumns
      ) {
        return undefined
      }
      const cell = { col, colspan, row, rowspan, source }
      for (let r = row; r < row + rowspan; r++) {
        for (let c = col; c < col + colspan; c++) {
          if (grid[r][c]) {
            return undefined
          }
          grid[r][c] = cell
        }
      }
      col += colspan
    }
  }

  const leaf = grid.at(-1) ?? []
  if (
    leaf.some((cell) => cell.colspan !== 1) ||
    grid.some(
      (row) =>
        row.length !== leaf.length ||
        Array.from(row).some((cell) => cell === undefined),
    )
  ) {
    return undefined
  }
  return grid
}

/** 将表头网格转换为表头行文本与合并单元格描述。 */
function convertHeaderLayout(grid: HeaderCell[][]): RecordValue {
  const merges: Omit<HeaderCell, 'source'>[] = []
  const rows = grid.map((cells, row) => {
    return cells.map((cell, col) => {
      if (row !== cell.row || col !== cell.col) {
        return ''
      }
      if (cell.rowspan > 1 || cell.colspan > 1) {
        merges.push({ col, colspan: cell.colspan, row, rowspan: cell.rowspan })
      }
      return stringValue(cell.source.title)
    })
  })
  return { headerMerges: merges, headerRows: rows }
}

/** 表格元素适配：映射列定义、分页行为与多级表头，布局差异生成提示。 */
function table(context: ElementContext): ElementNode {
  const o = context.options
  const sourceColumns = Array.isArray(o.columns)
    ? o.columns
    : context.type.columns
  const rows = Array.isArray(sourceColumns) ? sourceColumns : []
  const grid = readTableHeader(rows)
  const lastRow = rows.at(-1)
  const source =
    grid?.at(-1)?.map((cell) => cell.source) ??
    (Array.isArray(lastRow)
      ? lastRow.slice(0, maxHeaderColumns).map(record)
      : [])
  const columns = source
    .filter((column) => column.checked !== false)
    .map((column) => {
      const width = numberValue(column.width, 0)
      const align =
        column.align === 'right' || column.align === 'center'
          ? column.align
          : 'left'
      return {
        align,
        bind: stringValue(column.field).trim(),
        bodyStyle: align === 'left' ? undefined : { align },
        title: stringValue(column.title),
        width: width > 0 ? ptToMm(width) : 1,
        widthMode: width > 0 ? 'fixed' : 'weight',
      }
    })
  if (!columns.length && Array.isArray(o.fields)) {
    for (const rawField of o.fields) {
      const field = record(rawField)
      columns.push({
        align: 'left',
        bind: stringValue(field.field).trim(),
        bodyStyle: undefined,
        title: stringValue(field.text || field.title || field.field),
        width: 1,
        widthMode: 'weight',
      })
    }
  }
  if (!columns.length) {
    context.warn(
      'table-no-columns',
      context.path,
      trans('core.hiprint.tableNoColumns'),
    )
  }
  const rowsPerPage = Math.max(0, Math.trunc(numberValue(o.maxRows, 0)))
  const props: RecordValue = {
    columns,
    headerBackground: 'transparent',
    headerVisible: o.tableHeaderRepeat !== 'none',
    pagination: {
      crossPage: true,
      fillEmptyRows: Boolean(o.autoCompletion),
      fixedRows: rowsPerPage > 0,
      positionMode: 'fixed',
      repeatHeader:
        o.tableHeaderRepeat !== 'first' && o.tableHeaderRepeat !== 'none',
      rowsPerPage,
    },
    rows: [],
  }
  if (!grid) {
    context.warn(
      'table-invalid-header',
      `${context.path}.options.columns`,
      trans('core.hiprint.tableInvalidHeader'),
    )
  } else if (
    rows.length > 1 &&
    source.every((column) => column.checked !== false)
  ) {
    Object.assign(props, convertHeaderLayout(grid))
  } else if (rows.length > 1) {
    context.warn(
      'table-multilevel-header',
      `${context.path}.options.columns`,
      trans('core.hiprint.tableMultilevelHeader'),
    )
  }
  if (o.fontSize !== undefined) {
    props.fontSize = numberValue(o.fontSize, 9)
  }
  if (typeof o.fontFamily === 'string') {
    props.fontFamily = o.fontFamily
  }
  if (o.tableBodyRowHeight !== undefined) {
    props.minRowHeightMm = ptToMm(numberValue(o.tableBodyRowHeight, 0))
  }
  const node = createNode(context, 'table', props, 'array')
  const field = binding(context)
  if (field) {
    node.bindings = { rows: field }
    for (const column of columns) {
      if (column.bind) {
        context.collectField(
          `${field}[0].${column.bind}`,
          'string',
          context.path,
        )
      }
    }
  }
  context.warn('table-layout', context.path, trans('core.hiprint.tableLayout'))
  return node
}

/** hiprint 元素类型名到转换适配器的映射。 */
const adapters: Record<string, ElementAdapter> = {
  barcode: (context) => code(context, 'barcode'),
  hline: (context) => line(context, false),
  image,
  longText: text,
  oval: (context) => shape(context, 'ellipse'),
  qrcode: (context) => code(context, 'qrcode'),
  rect: (context) => shape(context, 'rect'),
  table,
  text: (context) => {
    const subType = stringValue(context.options.textType, 'text')
    if (subType === 'barcode' || subType === 'qrcode') {
      return code(context, subType)
    }
    if (subType !== 'text') {
      context.warn(
        'unsupported-text-type',
        context.path,
        trans('core.hiprint.unsupportedTextType', { type: subType }),
      )
    }
    return text(context)
  },
  vline: (context) => line(context, true),
}

/** 视为行为配置的属性名集合，转换时逐项生成不支持提示。 */
const behavioralKeys = new Set([
  'backgroundImage',
  'barAutoWidth',
  'barTextMode',
  'barWidth',
  'borderBottom',
  'borderLeft',
  'borderRadius',
  'borderRight',
  'borderTop',
  'content',
  'contentPaddingBottom',
  'contentPaddingLeft',
  'contentPaddingRight',
  'contentPaddingTop',
  'dataType',
  'evenPaperFooter',
  'firstPaperFooter',
  'fixed',
  'footerFormatter',
  'format',
  'formatter',
  'gridColumns',
  'gridColumnsDirection',
  'groupFields',
  'groupFieldsFormatter',
  'groupFooterFormatter',
  'groupFormatter',
  'lastPaperFooter',
  'leftOffset',
  'oddPaperFooter',
  'orient',
  'pageBreak',
  'panelLayoutOptions',
  'panelPaperRule',
  'qrCodeLevel',
  'rotate',
  'rowsColumnsMerge',
  'rowsColumnsMergeClean',
  'rowStyler',
  'scale',
  'showInPage',
  'style',
  'styler',
  'tableFooterRepeat',
  'tableHeaderRowHeight',
  'tableSummary',
  'tableTextType',
  'textContentWrap',
  'topOffset',
  'transform',
  'unShowInPage',
  'upperCase',
  'watermark',
  'watermarkOptions',
  'zIndex',
])

/** 递归检查配置中的函数与行为属性，逐项生成不支持提示。 */
function inspectBehavior(
  value: unknown,
  path: string,
  warn: ElementContext['warn'],
): void {
  const ancestors = new Set<object>()

  function visit(item: unknown, itemPath: string, depth: number): void {
    if (!item || typeof item !== 'object') {
      return
    }
    if (depth >= 64 || ancestors.has(item)) {
      warn(
        'unsupported-behavior',
        itemPath,
        trans('core.hiprint.skippedConfig'),
      )
      return
    }
    ancestors.add(item)
    if (Array.isArray(item)) {
      item.forEach((entry, index) =>
        visit(entry, `${itemPath}[${index}]`, depth + 1),
      )
    } else {
      for (const [key, entry] of Object.entries(item)) {
        const entryPath = `${itemPath}.${key}`
        if (
          typeof entry === 'function' ||
          (behavioralKeys.has(key) &&
            entry !== undefined &&
            entry !== null &&
            entry !== '' &&
            entry !== false &&
            entry !== 0)
        ) {
          warn(
            'unsupported-behavior',
            entryPath,
            trans('core.hiprint.unsupportedBehavior', { property: key }),
          )
        } else {
          visit(entry, entryPath, depth + 1)
        }
      }
    }
    ancestors.delete(item)
  }

  visit(value, path, 0)
}

/** 合并同一字段的多次类型声明，数组与对象类型优先。 */
function mergeFieldType(
  current: SchemaFieldType,
  incoming: SchemaFieldType,
): SchemaFieldType {
  if (current === incoming) {
    return current
  }
  if (current === 'array' || incoming === 'array') {
    return 'array'
  }
  if (current === 'object' || incoming === 'object') {
    return 'object'
  }
  return incoming
}

/** 创建字段收集器：将字段绑定路径归并为数据源字段树，非法路径生成提示。 */
function createFieldCollector(warn: ElementContext['warn']): {
  add: ElementContext['collectField']
  toDataSources: () => DataSource[]
} {
  const roots = new Map<string, DataSourceField>()

  function add(path: string, type: SchemaFieldType, sourcePath: string): void {
    if (path.startsWith('$document.') || path === '$index') {
      return
    }
    const segments = splitPath(path)
    if (
      !segments.length ||
      !isValidSourceKey(segments[0]) ||
      /[{}|]/.test(path)
    ) {
      warn(
        'invalid-field-path',
        sourcePath,
        trans('core.hiprint.invalidFieldPath', { field: path }),
      )
      return
    }

    let parent: DataSourceField | undefined
    for (let index = 0; index < segments.length; index++) {
      const name = segments[index]
      const next = segments[index + 1]
      let fieldType = type
      if (next !== undefined) {
        fieldType = 'object'
        if (/^\d+$/.test(next)) {
          fieldType = 'array'
          index++
        }
      }
      let field = parent
        ? parent.children?.find((entry) => entry.name === name)
        : roots.get(name)
      if (field) {
        field.type = mergeFieldType(field.type, fieldType)
      } else {
        field = { name, type: fieldType }
        if (parent) {
          parent.children ??= []
          parent.children.push(field)
        } else {
          roots.set(name, field)
        }
      }
      parent = field
    }
  }

  function toDataSources(): DataSource[] {
    return Array.from(roots, ([key, root]) => {
      return { key, label: key, schema: root.children, type: root.type }
    })
  }

  return { add, toDataSources }
}

/** 按面板配置创建页码文本元素，页码关闭时返回 undefined。 */
function createPageNumber(
  panel: RecordValue,
  page: PageNode,
  path: string,
  warn: ElementContext['warn'],
): ElementNode | undefined {
  if (panel.paperNumberDisabled) {
    return undefined
  }

  const format =
    stringValue(panel.paperNumberFormat) || '${paperNo}-${paperCount}'
  const text = format.replace(
    /\$\{([^}]+)\}/g,
    (placeholder, variable: string) => {
      if (variable === 'paperNo') {
        return expression('$document.pageNumber')
      }
      if (variable === 'paperCount') {
        return expression('$document.pageCount')
      }
      warn(
        'page-number-format',
        `${path}.paperNumberFormat`,
        trans('core.hiprint.pageNumberFormat', { variable: placeholder }),
      )
      return placeholder
    },
  )
  const left =
    numberValue(panel.paperNumberLeft, 0) ||
    Math.trunc(page.width / MM_PER_PT - 30)
  const top =
    numberValue(panel.paperNumberTop, 0) ||
    Math.trunc(page.height / MM_PER_PT - 22)
  const node = createElement(
    'text',
    {
      height: ptToMm(14),
      name: trans('core.hiprint.pageNumberName'),
      props: { fontSize: 9, text },
      width: ptToMm(100),
      x: ptToMm(left),
      y: ptToMm(top),
    },
    registry,
  )
  warn(
    'page-number-pagination',
    path,
    trans('core.hiprint.pageNumberPagination'),
  )
  return node
}

/** 转换单个 hiprint 元素：合并 tid 与内嵌类型定义后分发到适配器，类型不支持时返回 undefined。 */
function convertElement(
  rawElement: unknown,
  elementPath: string,
  types: HiprintConversionOptions['types'],
  warn: ElementContext['warn'],
  collectField: ElementContext['collectField'],
): ElementNode | undefined {
  const source = record(rawElement)
  const tid = stringValue(source.tid)
  const embedded = record(source.printElementType)
  const builtinName = tid.startsWith('defaultModule.')
    ? ownValue(builtinTypes, tid.slice('defaultModule.'.length))
    : undefined
  const provider = ownValue(types, tid)
  const definition: HiprintElementType = {
    ...(builtinName ? { type: builtinName } : {}),
    ...record(provider),
    ...embedded,
  }
  if (provider) {
    inspectBehavior(provider, `${elementPath}.provider`, warn)
  }
  const sourceType = stringValue(definition.type)
  const adapter = ownValue(adapters, sourceType)
  if (!adapter) {
    warn(
      'unsupported-element',
      elementPath,
      trans('core.hiprint.unsupportedElement', {
        type: sourceType || tid || trans('core.hiprint.missingType'),
      }),
    )
    return
  }
  const context: ElementContext = {
    collectField,
    options: {
      ...record(definition.options),
      ...record(source.options),
    },
    path: elementPath,
    sourceType,
    type: definition,
    warn,
  }
  return adapter(context)
}

/** 转换所有 panel 为设计器页面，处理页面尺寸校验、页码模板与元素列表。 */
function convertPanels(
  panels: unknown[],
  templates: PageTemplate[],
  options: HiprintConversionOptions,
  warn: ElementContext['warn'],
  collectField: ElementContext['collectField'],
): PageNode[] {
  return panels.map((rawPanel, panelIndex) => {
    const panel = record(rawPanel)
    const path = `panels[${panelIndex}]`
    const width = numberValue(panel.width, 0)
    const height = numberValue(panel.height, 0)
    if (width <= 0 || height <= 0) {
      throw new DesignerException(
        trans('core.hiprint.invalidPanel', { path }),
        {
          code: 'hiprint.invalid-panel',
        },
      )
    }
    const page = createPage(
      width,
      height,
      stringValue(panel.name) ||
        trans('core.hiprint.panelName', { number: panelIndex + 1 }),
    )
    page.templateId = NO_TEMPLATE_ID
    inspectBehavior(panel, path, warn)
    warn('panel-pagination', path, trans('core.hiprint.panelPagination'))
    if (panel.fontFamily) {
      warn('panel-font', `${path}.fontFamily`, trans('core.hiprint.panelFont'))
    }
    const pageNumber = createPageNumber(panel, page, path, warn)
    if (pageNumber) {
      const pageTemplate = createTemplate(
        trans('core.hiprint.pageTemplateName', { name: page.name }),
        page,
      )
      pageTemplate.page.elements.push(pageNumber)
      page.templateId = pageTemplate.id
      templates.push(pageTemplate)
    }
    if (!Array.isArray(panel.printElements)) {
      warn(
        'missing-elements',
        `${path}.printElements`,
        trans('core.hiprint.missingElements'),
      )
      return page
    }
    panel.printElements.forEach((rawElement, index) => {
      const node = convertElement(
        rawElement,
        `${path}.printElements[${index}]`,
        options.types,
        warn,
        collectField,
      )
      if (node) {
        page.elements.push(node)
      }
    })
    return page
  })
}

/**
 * 将 hiprint 模板（`getJson()` / `getJsonTid()` 的输出）转换为设计器文档。
 *
 * 按元素的类型定义分发到各类型适配器，并从字段绑定收集文档数据源；
 * 模板中的函数与行为配置按原样保留为提示，不执行源函数。
 *
 * @param input - hiprint 模板对象或 JSON 字符串。
 * @param options - 转换选项。
 * @returns 转换结果，包含设计器文档与提示列表。
 * @throws DesignerException JSON 无效（`hiprint.invalid-json`）、缺少 `panels`
 *   （`hiprint.invalid-template`）或 panel 尺寸非法（`hiprint.invalid-panel`）时抛出。
 *
 * @example
 * ```ts
 * import { convertHiprintTemplate } from '@printstack/print-studio'
 *
 * const { document, warnings } = convertHiprintTemplate(hiprintJson, {
 *   name: '迁移模板',
 * })
 * console.log(warnings) // 按 path 检查未完整转换的部分
 * ```
 */
export function convertHiprintTemplate(
  input: unknown,
  options: HiprintConversionOptions = {},
): HiprintConversionResult {
  let raw = input
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input) as unknown
    } catch {
      throw new DesignerException(trans('core.hiprint.invalidJson'), {
        code: 'hiprint.invalid-json',
      })
    }
  }
  const template = record(raw)
  if (!Array.isArray(template.panels) || template.panels.length === 0) {
    throw new DesignerException(trans('core.hiprint.invalidTemplate'), {
      code: 'hiprint.invalid-template',
    })
  }
  const warnings: HiprintConversionWarning[] = []
  function warn(code: string, path: string, message: string): void {
    warnings.push({ code, message, path })
  }
  const fieldCollector = createFieldCollector(warn)
  const templates: PageTemplate[] = []
  const pages = convertPanels(
    template.panels,
    templates,
    options,
    warn,
    fieldCollector.add,
  )
  return {
    document: {
      dataSources: fieldCollector.toDataSources(),
      name: options.name || trans('core.hiprint.importedName'),
      pages,
      templates,
      version: DOCUMENT_VERSION,
    },
    warnings,
  }
}

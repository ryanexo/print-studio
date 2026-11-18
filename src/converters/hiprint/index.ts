import type {
  DataSource,
  DataSourceField,
  ElementNode,
  PageNode,
  PageTemplate,
  PrintDocument,
  SchemaFieldType,
} from '@/core/types'

import { splitPath } from '@/core/data-context'
import { isValidSourceKey } from '@/core/data-source'
import {
  createElement,
  createPage,
  createTemplate,
  DOCUMENT_VERSION,
  NO_TEMPLATE_ID,
} from '@/core/document-model'
import { DesignerException } from '@/core/errors'
import { MM_PER_PT, ptToMm } from '@/core/units'
import { createBuiltinElementRegistry } from '@/elements'
import { trans } from '@/locales/runtime'

/** A JSON-compatible hiprint element type or provider definition. */
export interface HiprintElementType extends Record<string, unknown> {
  columns?: unknown
  field?: unknown
  tid?: unknown
  title?: unknown
  type?: unknown
}

export interface HiprintConversionWarning {
  code: string
  message: string
  path: string
}

export interface HiprintConversionOptions {
  name?: string
  /** Definitions keyed by tid, needed when getJsonTid() omits printElementType. */
  types?: Record<string, HiprintElementType>
}

export interface HiprintConversionResult {
  document: PrintDocument
  warnings: HiprintConversionWarning[]
}

type RecordValue = Record<string, unknown>
type ElementAdapter = (context: ElementContext) => ElementNode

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

function image(context: ElementContext): ElementNode {
  const field = binding(context)
  return createNode(context, 'image', {
    fit: stringValue(context.options.fit, 'contain'),
    src: field
      ? expression(field)
      : stringValue(context.options.src || context.type.data),
  })
}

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
      if (root.type !== 'object') {
        return { key, label: key, rootValue: true, schema: [root] }
      }
      const schema = root.children ?? []
      return { key, label: key, rootValue: false, schema }
    })
  }

  return { add, toDataSources }
}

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

/** Convert a hiprint getJson()/getJsonTid() template without executing source functions. */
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

// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { ElementNode, PrintDocument } from '@/core/types'
import type { TableProps } from '@/elements/table/table-style'

import { buildSampleInput } from '@/core/data-source'
import { expandDocument } from '@/core/document-expand'
import { deserializeDocument } from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
import { createBuiltinTemplateProvider } from '@/designer/template-library/builtin-templates'
import { registerBuiltinElements } from '@/elements'
import { resolveSummaryValues } from '@/elements/table/table-layout'
import { resolveTableMerges } from '@/elements/table/table-merges'
import { trans } from '@/locales/runtime'

beforeEach(() => {
  registerBuiltinElements()
})

function loadDocument(entryId: string): PrintDocument {
  const provider = createBuiltinTemplateProvider(elementRegistry)
  const listed = provider.list()
  const entries = Array.isArray(listed) ? listed : []
  const entry = entries.find((item) => {
    return item.id === entryId
  })
  if (!entry) {
    throw new Error(`Missing builtin template entry: ${entryId}`)
  }
  const loaded = entry.load()
  if (loaded instanceof Promise) {
    throw new Error('Builtin template entries load synchronously')
  }
  return loaded
}

function deserialize(raw: PrintDocument): PrintDocument {
  return deserializeDocument(JSON.parse(JSON.stringify(raw))).document
}

function findTable(page: { elements: ElementNode[] }): ElementNode {
  const table = page.elements.find(
    (node) => node.type === 'table' && Array.isArray(node.props.rows),
  )
  if (!table) {
    throw new Error('Expanded page is missing the detail table')
  }
  return table
}

function summaryValues(table: ElementNode): string[] {
  return (table.props.summary as { values?: string[] }).values ?? []
}

function rowsOf(table: ElementNode): string[][] {
  return table.props.rows as string[][]
}

function computedMerges(table: ElementNode) {
  return resolveTableMerges(table.props as unknown as TableProps)
}

describe('builtin document templates', () => {
  it.each([
    ['builtin.purchaseOrder'],
    ['builtin.costSheet'],
    ['builtin.invoice'],
  ])(
    'round-trips %s through deserialization and expands sample data without warnings',
    (entryId) => {
      const raw = loadDocument(entryId)
      const { document, skippedTypes } = deserializeDocument(
        JSON.parse(JSON.stringify(raw)),
      )
      expect(skippedTypes).toEqual([])
      expect(document.name).toBe(raw.name)
      expect(document.templates?.length).toBeGreaterThanOrEqual(
        raw.templates?.length ?? 0,
      )
      expect(expandDocument(document, buildSampleInput(document)).warnings).toEqual(
        [],
      )
    },
  )

  it('keeps order info on the first page and repeats page template content on continuation pages', () => {
    const document = deserialize(loadDocument('builtin.purchaseOrder'))
    const result = expandDocument(document, buildSampleInput(document))
    expect(result.document.pages).toHaveLength(2)

    const firstTable = findTable(result.document.pages[0])
    const lastTable = findTable(result.document.pages[1])
    expect(rowsOf(firstTable)).toHaveLength(12)
    expect(rowsOf(lastTable)).toHaveLength(3)
    expect(lastTable.props.headerVisible).toBe(true)
    expect(firstTable.props.resolvedMerges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ col: 2, row: 0, rowspan: 5 }),
        expect.objectContaining({ col: 2, row: 10, rowspan: 2 }),
      ]),
    )

    const pageTitle = result.document.pages[1].elements.find(
      (node) =>
        node.type === 'text' &&
        node.props.text === trans('designer.templateLibrary.purchaseOrderName'),
    )
    expect(pageTitle).toBeDefined()
    expect(summaryValues(lastTable)[4]).toBe('1297')
    expect(summaryValues(lastTable)[6]).toBe('12,968.40')
  })

  it('keeps merged category anchors on continuation rows', () => {
    const document = deserialize(loadDocument('builtin.purchaseOrder'))
    const result = expandDocument(document, buildSampleInput(document))
    const lastTable = findTable(result.document.pages[1])
    expect(rowsOf(lastTable)[0][2]).toBe(
      trans('designer.templateLibrary.purchaseOrderCategoryOffice'),
    )
  })

  it('renders the cost sheet with rule merges and static summary merges', () => {
    const document = deserialize(loadDocument('builtin.costSheet'))
    const result = expandDocument(document, buildSampleInput(document))
    expect(result.document.pages).toHaveLength(1)

    const detail = findTable(result.document.pages[0])
    expect(detail.props.mergeRules).toEqual([
      { columns: [0], fields: ['category'], type: 'fields' },
    ])
    expect(computedMerges(detail)).toEqual([
      { col: 0, colspan: 1, row: 0, rowspan: 3 },
      { col: 0, colspan: 1, row: 3, rowspan: 2 },
      { col: 0, colspan: 1, row: 5, rowspan: 2 },
      { col: 0, colspan: 1, row: 7, rowspan: 2 },
    ])
    expect(
      resolveSummaryValues(detail.props as unknown as TableProps, rowsOf(detail))[5],
    ).toBe('181,126.00')

    const summaryTable = result.document.pages[0].elements.filter(
      (node) => node.type === 'table',
    )[1]
    expect(summaryTable.props.merges).toEqual([
      { col: 2, colspan: 1, row: 2, rowspan: 2 },
      { col: 3, colspan: 1, row: 2, rowspan: 2 },
    ])
    expect(rowsOf(summaryTable)).toHaveLength(4)
  })

  it('replaces overflowing invoice details with the sales list notice and generates list pages', () => {
    const document = deserialize(loadDocument('builtin.invoice'))
    const result = expandDocument(document, buildSampleInput(document))
    expect(result.document.pages).toHaveLength(3)

    const homeTable = findTable(result.document.pages[0])
    const message = trans('designer.templateLibrary.invoiceOverflowMessage')
    expect(rowsOf(homeTable)).toEqual([[message, '', '', '', '', '', '', '']])
    expect(summaryValues(homeTable)[5]).toBe('25,588.00')
    expect(summaryValues(homeTable)[7]).toBe('3,326.44')

    const firstList = findTable(result.document.pages[1])
    const lastList = findTable(result.document.pages[2])
    expect(rowsOf(firstList)).toHaveLength(12)
    expect(rowsOf(lastList)).toHaveLength(8)
    expect(rowsOf(lastList)[0][0]).toBe(
      trans('designer.templateLibrary.invoiceItem13Name'),
    )
    expect(summaryValues(lastList)[5]).toBe('25,588.00')
    expect(summaryValues(lastList)[7]).toBe('3,326.44')
    for (const listTable of [firstList, lastList]) {
      expect(listTable.props.headerVisible).toBe(true)
    }

    const homeTableBottom = homeTable.y + homeTable.height
    const totalFrame = result.document.pages[0].elements.find(
      (node) =>
        node.name ===
        trans('designer.templateLibrary.invoiceTotalFrameName'),
    )
    expect(totalFrame).toBeDefined()
    expect(totalFrame?.y).toBeCloseTo(homeTableBottom, 1)
  })

  it('keeps the whole invoice on one page when details fit the threshold', () => {
    const document = deserialize(loadDocument('builtin.invoice'))
    const input = buildSampleInput(document) as {
      invoice: { items: unknown[] }
    }
    input.invoice.items = input.invoice.items.slice(0, 6)
    const result = expandDocument(document, input)
    expect(result.document.pages).toHaveLength(1)
    const homeTable = findTable(result.document.pages[0])
    expect(rowsOf(homeTable)).toHaveLength(6)
  })
})

import { describe, expect, it } from 'vitest'

import { buildSampleInput } from '@/core/data-source'
import { findBindingField, findSourceCollection } from '@/core/data-source-path'
import { deserializeDocument } from '@/core/document-model'
import { createBuiltinElementRegistry } from '@/elements'
import { trans } from '@/locales/runtime'
import { renderPrintTemplate } from '@/parser'

import upstreamTemplate from './fixtures/upstream-template1.json'
import { convertHiprintTemplate } from './index'

const template = {
  panels: [
    {
      height: 297,
      paperFooter: 800,
      paperHeader: 20,
      printElements: [
        {
          options: {
            field: 'customer.name',
            fontSize: 12,
            height: 36,
            left: 72,
            lineHeight: 18,
            title: 'Customer',
            top: 36,
            width: 144,
          },
          printElementType: { type: 'text' },
        },
        {
          options: { height: 10, left: 10, top: 30, width: 100 },
          printElementType: { type: 'hline' },
        },
        {
          options: { height: 100, left: 10, top: 50, width: 10 },
          printElementType: { type: 'vline' },
        },
        {
          options: {
            columns: [
              [
                { field: 'name', title: 'Name', width: 50 },
                { checked: false, field: 'hidden', title: 'Hidden', width: 50 },
              ],
            ],
            field: 'items',
            height: 30,
            left: 10,
            top: 100,
            width: 100,
          },
          printElementType: { type: 'table' },
        },
        {
          options: {
            field: 'code',
            height: 30,
            hideTitle: true,
            left: 10,
            textType: 'barcode',
            top: 150,
            width: 80,
          },
          printElementType: { type: 'text' },
        },
        {
          options: {
            height: 50,
            left: 10,
            src: 'logo.png',
            top: 190,
            width: 50,
          },
          printElementType: { type: 'image' },
        },
      ],
      width: 210,
    },
  ],
}

describe('convertHiprintTemplate', () => {
  it('converts the upstream getJson sample without dropping supported elements', () => {
    const { document, warnings } = convertHiprintTemplate(upstreamTemplate)
    expect(document.pages[0].elements).toHaveLength(32)
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'unsupported-element',
          path: 'panels[0].printElements[30]',
        }),
      ]),
    )
    expect(
      deserializeDocument(document, createBuiltinElementRegistry())
        .skippedTypes,
    ).toEqual([])
  })
  it('converts geometry, bindings, table columns and point-based lines', async () => {
    const { document, warnings } = convertHiprintTemplate(
      JSON.stringify(template),
    )
    const [text, horizontal, vertical, table, barcode, image] =
      document.pages[0].elements
    expect(document.pages[0]).toMatchObject({ height: 297, width: 210 })
    expect(text).toMatchObject({
      height: 12.7,
      props: {
        fontSize: 12,
        lineHeight: 1.5,
        text: 'Customer\uFF1A{{ customer.name }}',
      },
      width: 50.8,
      x: 25.4,
      y: 12.7,
    })
    expect(horizontal.points?.[0].y).toBeCloseTo((30 * 25.4) / 72)
    expect(horizontal.points?.[1].x).toBeCloseTo((110 * 25.4) / 72)
    expect(vertical.points?.[1].y).toBeCloseTo((150 * 25.4) / 72)
    expect(table.bindings).toEqual({ rows: 'items' })
    expect(table.props.columns).toMatchObject([
      { bind: 'name', title: 'Name', widthMode: 'fixed' },
    ])
    expect(barcode).toMatchObject({
      props: { displayValue: false, value: '{{ code }}' },
      type: 'barcode',
    })
    expect(image.props.src).toBe('logo.png')
    expect(warnings.map((warning) => warning.code)).toContain('table-layout')
    const restored = deserializeDocument(
      document,
      createBuiltinElementRegistry(),
    )
    expect(restored.skippedTypes).toEqual([])
    expect(restored.document.pages[0]).toMatchObject({
      height: 297,
      templateId: document.templates?.[0].id,
      width: 210,
    })
    expect(restored.document.pages[0].elements).toHaveLength(6)
    expect(document.dataSources).toEqual([
      {
        key: 'customer',
        label: 'customer',
        rootValue: false,
        schema: [{ name: 'name', type: 'string' }],
      },
      {
        key: 'items',
        label: 'items',
        rootValue: true,
        schema: [
          {
            children: [{ name: 'name', type: 'string' }],
            name: 'items',
            type: 'array',
          },
        ],
      },
      {
        key: 'code',
        label: 'code',
        rootValue: true,
        schema: [{ name: 'code', type: 'string' }],
      },
    ])
    const output = await renderPrintTemplate(restored.document, {
      code: '123456',
      customer: { name: 'Alice' },
      items: [{ name: 'Format' }],
    })
    expect(output.html).toContain('Customer\uFF1AAlice')
    expect(output.html).toContain('Format')
  })

  it('resolves getJsonTid definitions and warns about runtime code and unknown types', () => {
    const source = {
      panels: [
        {
          height: 150,
          printElements: [
            {
              options: { field: 'name', formatter: 'function() { return 1 }' },
              tid: 'custom.customer',
            },
            { options: { title: 'Default' }, tid: 'defaultModule.text' },
            { options: {}, tid: 'unknown.type' },
          ],
          width: 100,
        },
      ],
    }
    const result = convertHiprintTemplate(source, {
      types: { 'custom.customer': { title: 'Full name', type: 'text' } },
    })
    expect(
      result.document.pages[0].elements
        .slice(0, 2)
        .map((node) => node.props.text),
    ).toEqual(['Full name\uFF1A{{ name }}', 'Default'])
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'unsupported-behavior',
          path: 'panels[0].printElements[0].options.formatter',
        }),
        expect.objectContaining({
          code: 'unsupported-element',
          path: 'panels[0].printElements[2]',
        }),
      ]),
    )
  })

  it('preserves multi-row header spans with row-spanning leaf columns', () => {
    const source = {
      panels: [
        {
          height: 297,
          printElements: [
            {
              options: {
                columns: [
                  [
                    { field: 'id', rowspan: 2, title: 'ID', width: 50 },
                    { colspan: 2, title: 'Details' },
                  ],
                  [
                    { field: 'name', title: 'Full name', width: 60 },
                    { field: 'count', title: 'Quantity', width: 70 },
                  ],
                ],
                field: 'items',
              },
              printElementType: { type: 'table' },
            },
          ],
          width: 210,
        },
      ],
    }
    const { document } = convertHiprintTemplate(source)
    const props = document.pages[0].elements[0].props
    expect(props.columns).toMatchObject([
      { bind: 'id' },
      { bind: 'name' },
      { bind: 'count' },
    ])
    expect(props.headerRows).toEqual([
      ['ID', 'Details', ''],
      ['', 'Full name', 'Quantity'],
    ])
    expect(props.headerMerges).toEqual([
      { col: 0, colspan: 1, row: 0, rowspan: 2 },
      { col: 1, colspan: 2, row: 0, rowspan: 1 },
    ])
  })

  it('skips unknown types even when they match inherited object properties', () => {
    const { document, warnings } = convertHiprintTemplate({
      panels: [
        {
          height: 100,
          paperNumberDisabled: true,
          printElements: [
            { printElementType: { type: 'constructor' } },
            { printElementType: { type: '__proto__' } },
            { tid: 'defaultModule.toString' },
          ],
          width: 100,
        },
      ],
    })

    expect(document.pages[0].elements).toEqual([])
    expect(
      warnings.filter((warning) => warning.code === 'unsupported-element'),
    ).toHaveLength(3)
  })

  it('falls back to leaf columns for unbounded or overlapping header spans', () => {
    const columns = [
      [[{ colspan: 1e100 }], [{ field: 'name', title: 'Name' }]],
      [
        [{ colspan: 2 }, { rowspan: 2 }],
        [{ colspan: 3, field: 'name', title: 'Name' }],
      ],
    ]
    const { document, warnings } = convertHiprintTemplate({
      panels: [
        {
          height: 100,
          paperNumberDisabled: true,
          printElements: columns.map((header) => {
            return {
              options: { columns: header },
              printElementType: { type: 'table' },
            }
          }),
          width: 100,
        },
      ],
    })

    expect(
      warnings.filter((warning) => warning.code === 'table-invalid-header'),
    ).toHaveLength(2)
    for (const node of document.pages[0].elements) {
      expect(node.props.columns).toMatchObject([
        { bind: 'name', title: 'Name', widthMode: 'weight' },
      ])
      expect(node.props.headerMerges ?? []).toEqual([])
    }
  })

  it('rejects malformed input and empty panels', () => {
    expect(() => convertHiprintTemplate('{')).toThrow(
      expect.objectContaining({ code: 'hiprint.invalid-json' }),
    )
    expect(() => convertHiprintTemplate({ panels: [] })).toThrow(
      expect.objectContaining({ code: 'hiprint.invalid-template' }),
    )
    expect(() =>
      convertHiprintTemplate({ panels: [{ height: 1, width: -1 }] }),
    ).toThrow(expect.objectContaining({ code: 'hiprint.invalid-panel' }))
  })

  it('retains non-A4 page size after deserialization', () => {
    const { document } = convertHiprintTemplate({
      panels: [
        {
          height: 150,
          paperNumberDisabled: true,
          printElements: [],
          width: 100,
        },
      ],
    })
    const restored = deserializeDocument(
      document,
      createBuiltinElementRegistry(),
    )
    expect(restored.document.pages[0]).toMatchObject({
      height: 150,
      templateId: 'template-none',
      width: 100,
    })
  })

  it('converts page number coordinates and supported format variables', async () => {
    const { document, warnings } = convertHiprintTemplate({
      panels: [
        {
          height: 297,
          paperNumberFormat: 'Page ${paperNo} of ${paperCount}',
          paperNumberLeft: 72,
          paperNumberTop: 144,
          printElements: [],
          width: 210,
        },
      ],
    })
    expect(document.pages[0].elements).toHaveLength(0)
    expect(document.pages[0].templateId).toBe(document.templates?.[0].id)
    expect(document.templates?.[0].page.id).toBe(document.templates?.[0].id)
    expect(document.templates?.[0].page.elements[0]).toMatchObject({
      name: trans('core.hiprint.pageNumberName'),
      props: {
        fontSize: 9,
        text: 'Page {{ $document.pageNumber }} of {{ $document.pageCount }}',
      },
      type: 'text',
      x: 25.4,
      y: 50.8,
    })
    expect(
      warnings.some((warning) => warning.code === 'page-number-pagination'),
    ).toBe(true)
    expect(
      warnings.some((warning) => warning.path.endsWith('paperNumberLeft')),
    ).toBe(false)
    const rendered = await renderPrintTemplate(document, {})
    expect(rendered.html).toContain('Page 1 of 1')
  })

  it('respects hidden page numbers and warns about unsupported format expressions', () => {
    const { document, warnings } = convertHiprintTemplate({
      panels: [
        {
          height: 150,
          paperNumberDisabled: true,
          printElements: [],
          width: 100,
        },
        {
          height: 150,
          paperNumberFormat: '${paperNo + 1}',
          printElements: [],
          width: 100,
        },
      ],
    })
    expect(document.pages[0].elements).toHaveLength(0)
    expect(document.pages[0].templateId).toBe('template-none')
    expect(document.pages[1].templateId).toBe(document.templates?.[0].id)
    expect(document.templates?.[0].page.elements[0].props.text).toBe(
      '${paperNo + 1}',
    )
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'page-number-format',
          path: 'panels[1].paperNumberFormat',
        }),
      ]),
    )
    expect(
      warnings.every((warning) => /[\u4e00-\u9fff]/.test(warning.message)),
    ).toBe(true)
  })

  it('collects provider and nested table fields without duplicating paths', () => {
    const { document } = convertHiprintTemplate(
      {
        panels: [
          {
            height: 150,
            paperNumberDisabled: true,
            printElements: [
              { tid: 'custom.image' },
              {
                options: { field: 'order.customer.name' },
                printElementType: { type: 'text' },
              },
              {
                options: { field: 'order.customer.name' },
                printElementType: { type: 'text' },
              },
              {
                options: {
                  columns: [[{ field: 'product.name', title: 'Product' }]],
                  field: 'order.items',
                },
                printElementType: { type: 'table' },
              },
            ],
            width: 100,
          },
        ],
      },
      {
        types: { 'custom.image': { field: 'logo', type: 'image' } },
      },
    )
    const sources = document.dataSources ?? []
    expect(findBindingField(sources, 'logo')?.field.type).toBe('string')
    expect(findBindingField(sources, 'order.customer.name')?.field.type).toBe(
      'string',
    )
    expect(
      findSourceCollection(sources[1], 'order.items')?.children,
    ).toMatchObject([
      {
        children: [{ name: 'name', type: 'string' }],
        name: 'product',
        type: 'object',
      },
    ])
    expect(
      sources[1].schema.filter((field) => field.name === 'customer'),
    ).toHaveLength(1)
    expect(buildSampleInput(document)).toMatchObject({
      logo: expect.any(String),
      order: {
        customer: { name: expect.any(String) },
        items: [{ product: { name: expect.any(String) } }],
      },
    })
  })

  it('keeps a sole nested collection distinct from a root array', () => {
    const { document } = convertHiprintTemplate({
      panels: [
        {
          height: 150,
          paperNumberDisabled: true,
          printElements: [
            {
              options: { columns: [[{ field: 'name' }]], field: 'order.items' },
              printElementType: { type: 'table' },
            },
            {
              options: { field: 'order.items[0].name' },
              printElementType: { type: 'text' },
            },
          ],
          width: 100,
        },
      ],
    })
    const restored = deserializeDocument(
      document,
      createBuiltinElementRegistry(),
    )
    const sources = restored.document.dataSources ?? []
    expect(findBindingField(sources, 'order.items[0].name')?.field.type).toBe(
      'string',
    )
    expect(findSourceCollection(sources[0], 'order')).toBeUndefined()
    expect(findSourceCollection(sources[0], 'order.items')?.children).toEqual([
      { name: 'name', type: 'string' },
    ])
    expect(buildSampleInput(restored.document)).toMatchObject({
      order: { items: [{ name: expect.any(String) }] },
    })
  })

  it('uses a separate page template per panel and repeats page numbers on continuation pages', async () => {
    const { document } = convertHiprintTemplate({
      panels: [
        {
          height: 150,
          paperNumberFormat: 'Page ${paperNo}/${paperCount}',
          printElements: [
            {
              options: {
                columns: [[{ field: 'name', title: 'Name', width: 100 }]],
                field: 'items',
                height: 80,
                maxRows: 1,
                width: 200,
              },
              printElementType: { type: 'table' },
            },
          ],
          width: 100,
        },
        { height: 180, printElements: [], width: 120 },
      ],
    })
    expect(document.templates).toHaveLength(2)
    expect(document.pages.map((page) => page.templateId)).toEqual(
      document.templates?.map((pageTemplate) => pageTemplate.id),
    )
    expect(
      document.templates?.map((pageTemplate) => pageTemplate.page.width),
    ).toEqual([100, 120])
    expect(
      document.dataSources?.some((source) => source.key === '$document'),
    ).toBe(false)
    const rendered = await renderPrintTemplate(document, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    })
    expect(rendered.html).toContain('Page 1/4')
    expect(rendered.html).toContain('Page 2/4')
    expect(rendered.html).toContain('Page 3/4')
  })
})

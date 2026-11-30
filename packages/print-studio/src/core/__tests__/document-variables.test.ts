import { beforeEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '../../elements'
import { renderPrintTemplate } from '../../parser'
import {
  createChildContext,
  resolveTemplateString,
  WarningCollector,
} from '../data-context'
import { expandDocument } from '../document-expand'
import { createElement, createPage, createTemplate } from '../document-model'
import {
  createDocumentDataContext,
  resolveDocumentVariables,
} from '../document-variable-resolver'
import { documentVariableRegistry } from '../document-variables'

beforeEach(() => {
  registerBuiltinElements()
})

describe('document variables', () => {
  it('keeps expression-like business values literal throughout rendering', async () => {
    const page = createPage()
    page.elements = [
      createElement('text', {
        props: { text: '{{ literal }} / {{ $document.pageNumber }}' },
      }),
      createElement('table', {
        bindings: { rows: 'items' },
        props: { columns: [{ bind: 'name', title: 'Name' }] },
      }),
    ]
    const template = createTemplate('Footer')
    template.page.elements = [
      createElement('text', { props: { text: '{{ literal }}' } }),
    ]
    page.templateId = template.id
    const document = {
      name: 'Doc',
      pages: [page],
      templates: [template],
      version: '1.0',
    }
    const input = {
      items: [{ name: '{{ $document.pageCount }}' }],
      literal: '{{ $document.pageNumber }}',
    }
    const result = expandDocument(document, input)
    expect(result.warnings).toEqual([])
    expect(result.document.pages[0].elements[0].props.text).toBe(
      '{{ $document.pageNumber }}',
    )
    expect(result.document.pages[0].elements[1].props.text).toBe(
      '{{ $document.pageNumber }} / 1',
    )
    expect(result.document.pages[0].elements[2].props.rows).toEqual([
      ['{{ $document.pageCount }}'],
    ])
    const rendered = await renderPrintTemplate(document, input)
    expect(rendered.html).toContain('{{ $document.pageNumber }} / 1')
    expect(rendered.html).toContain('{{ $document.pageCount }}')
  })

  it('preserves native dates and exact business expression text in the variable pass', () => {
    const page = createPage()
    const date = new Date(2026, 10, 6)
    page.elements = [
      createElement('text', {
        props: {
          date,
          now: '{{ $document.now }}',
          text: '{{business}}/{{ $document.pageNumber }}',
        },
      }),
    ]
    const result = resolveDocumentVariables(
      { name: 'Doc', pages: [page], version: '1.0' },
      new WarningCollector(),
      date,
    )
    expect(result.pages[0].elements[0].props.date).toBe(date)
    expect(result.pages[0].elements[0].props.now).toBe(date)
    expect(result.pages[0].elements[0].props.text).toBe('{{business}}/1')
  })

  it('does not resurrect registrations disposed while overridden', () => {
    const definition = {
      label: () => 'Custom',
      name: 'custom',
      resolve: () => 1,
      type: 'number' as const,
    }
    const disposeFirst = documentVariableRegistry.register(definition)
    const disposeSecond = documentVariableRegistry.register({
      ...definition,
      resolve: () => 2,
    })
    disposeFirst()
    disposeSecond()
    disposeSecond()
    expect(documentVariableRegistry.get('custom')).toBeUndefined()
  })

  it('reports missing variable warnings with the source element', () => {
    const page = createPage()
    page.elements = [
      createElement('text', {
        name: 'Footer',
        props: { text: '{{ $document.missing }}' },
      }),
    ]
    const warnings = new WarningCollector()
    resolveDocumentVariables(
      { name: 'Doc', pages: [page], version: '1.0' },
      warnings,
    )
    expect(warnings.list()).toHaveLength(1)
    expect(warnings.list()[0]).toContain('Footer')
  })

  it('defers document variables while preserving loop and business values', () => {
    const context = createChildContext(
      createDocumentDataContext({ customer: 'Alice' }),
      {
        collectionPath: 'items',
        index: 2,
        item: { name: 'Item' },
      },
    )
    const warnings = new WarningCollector()
    expect(
      resolveTemplateString(
        '{{ customer }} / {{ name }} / {{ $index }} / {{ $rowNumber }} / {{ $document.pageNumber }}',
        context,
        warnings,
      ),
    ).toBe('Alice / Item / 2 / 3 / {{ $document.pageNumber }}')
    expect(warnings.list()).toEqual([])
  })

  it('resolves nested props, native scalar types and one shared output time', () => {
    const pages = [createPage(), createPage()]
    for (const page of pages) {
      page.elements = [
        createElement('text', {
          props: {
            nested: [{ value: '{{ $document.pageNumber }}' }],
            text: '{{ $document.documentName }}:{{ $document.pageNumber }}/{{ $document.pageCount }}',
            time: '{{ $document.now | date:yyyy-MM-dd HH:mm:ss }}',
            untouched: '{{ business }}',
          },
        }),
      ]
    }
    const document = { name: 'Invoice', pages, version: '1.0' }
    const output = resolveDocumentVariables(
      document,
      new WarningCollector(),
      new Date(2026, 10, 6, 9, 8, 7),
    )
    expect(output.pages[0].elements[0].props).toMatchObject({
      nested: [{ value: 1 }],
      text: 'Invoice:1/2',
      time: '2026-11-06 09:08:07',
      untouched: '{{ business }}',
    })
    expect(output.pages[1].elements[0].props.text).toBe('Invoice:2/2')
    expect(pages[0].elements[0].props.text).toContain('{{')
  })

  it('supports registration and cleanup of additional variables', () => {
    const dispose = documentVariableRegistry.register({
      label: () => 'Section',
      name: 'section',
      resolve: () => 'A',
      type: 'string',
    })
    const page = createPage()
    page.elements = [
      createElement('text', { props: { text: '{{ $document.section }}' } }),
    ]
    try {
      const output = resolveDocumentVariables({
        name: 'Doc',
        pages: [page],
        version: '1.0',
      })
      expect(output.pages[0].elements[0].props.text).toBe('A')
    } finally {
      dispose()
    }
    expect(documentVariableRegistry.get('section')).toBeUndefined()
  })

  it('uses final pagination for template parity, page number and total count', () => {
    const template = createTemplate('Footer', { height: 60, width: 60 })
    template.oddPages = false
    template.background = '#ffeecc'
    template.page.elements = [
      createElement('text', {
        props: {
          text: '{{ $document.pageNumber }}/{{ $document.pageCount }} {{ customer }}',
        },
      }),
    ]
    const page = createPage(60, 60)
    page.templateId = template.id
    const member = createElement('text', {
      height: 20,
      props: { text: '{{ name }}' },
      width: 20,
      y: 10,
    })
    page.elements = [member]
    const result = expandDocument(
      {
        name: 'Doc',
        pages: [page],
        repeatGroups: [
          {
            collection: 'items',
            columns: 1,
            direction: 'vertical',
            elementIds: [member.id],
            gapX: 2,
            gapY: 2,
            id: 'group',
            name: 'Group',
            pageId: page.id,
          },
        ],
        templates: [template],
        version: '1.0',
      },
      {
        customer: 'Alice',
        items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      },
    )
    expect(result.warnings).toEqual([])
    expect(result.document.pages).toHaveLength(2)
    expect(
      result.document.pages[0].elements.map((node) => node.props.text),
    ).toEqual(['A', 'B'])
    expect(
      result.document.pages[1].elements.map((node) => node.props.text),
    ).toEqual(['2/2 Alice', 'C'])
    expect(result.document.pages[0].background).toBe('#ffffff')
    expect(result.document.pages[1].background).toBe('#ffeecc')
  })
})

import { beforeEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '@/elements'
import { tableElement } from '@/elements/definitions/table-element'

import type { ElementNode, PrintDocument, RepeatGroup } from '../types'

import { expandDocument } from '../document-expand'
import {
  createElement,
  createPage,
  deserializeDocument,
} from '../document-model'

beforeEach(() => {
  registerBuiltinElements()
})

function createTemplate(
  nodes: ElementNode[],
  groups: Partial<RepeatGroup>[] = [],
): PrintDocument {
  const page = createPage(60, 60, 'Page')
  page.id = 'page'
  page.elements = nodes
  page.guides = [{ id: 'guide', orientation: 'horizontal', position: 10 }]

  return {
    name: 'Template',
    pages: [page],
    repeatGroups: groups.map((group, index) => {
      return {
        collection: 'items',
        columns: 1,
        direction: 'vertical',
        elementIds: [nodes[1].id],
        gapX: 2,
        gapY: 2,
        id: `group-${index}`,
        name: 'Group',
        pageId: page.id,
        ...group,
      }
    }),
    version: '1.0',
  }
}

function createNodes(): ElementNode[] {
  return [
    createElement('text', {
      height: 5,
      props: { content: { format: 'plain', value: '{{ title }}' } },
      y: 0,
    }),
    createElement('text', {
      height: 20,
      props: { content: { format: 'plain', value: '{{ name }}:{{ $index }}' } },
      width: 20,
      x: 5,
      y: 10,
    }),
  ]
}

describe('document expansion', () => {
  it('renders 100 records on separate pages at their designed positions', () => {
    const template = createTemplate(createNodes(), [{ direction: 'page' }])
    const original = JSON.stringify(template)
    const { document: restored } = deserializeDocument(JSON.parse(original))
    expect(restored.repeatGroups?.[0].direction).toBe('page')
    const result = expandDocument(restored, {
      items: Array.from({ length: 100 }, (_, index) => {
        return { name: `Record ${index}` }
      }),
      title: 'Header',
    })
    expect(result.warnings).toEqual([])
    expect(result.document.pages).toHaveLength(100)
    result.document.pages.forEach((page, index) => {
      const repeated = page.elements.find(
        (node) =>
          (node.props.content as undefined | { value: string })?.value !==
          'Header',
      )
      expect(repeated).toMatchObject({
        props: {
          content: { format: 'plain', value: `Record ${index}:${index}` },
        },
        x: 5,
        y: 10,
      })
    })
    expect(new Set(result.document.pages.map((page) => page.id)).size).toBe(100)
    expect(JSON.stringify(template)).toBe(original)
  })

  it.each([0, 1])(
    'does not append a blank page for %i page-repeat records',
    (count) => {
      const template = createTemplate(createNodes(), [{ direction: 'page' }])
      const result = expandDocument(template, {
        items: Array.from({ length: count }, () => {
          return { name: 'A' }
        }),
        title: 'Header',
      })
      expect(result.document.pages).toHaveLength(1)
      expect(result.document.pages[0].elements).toHaveLength(1 + count)
    },
  )

  it('keeps subsequent repeat groups off pages reserved by page repeats', () => {
    const nodes = createNodes()
    const next = createElement('text', {
      height: 5,
      props: { content: { format: 'plain', value: 'Next {{ name }}' } },
      y: 40,
    })
    nodes.push(next)
    const template = createTemplate(nodes, [
      { direction: 'page' },
      { elementIds: [next.id] },
    ])
    const result = expandDocument(template, { items: [{ name: 'A' }] })
    expect(result.document.pages).toHaveLength(2)
    expect(
      (
        result.document.pages[1].elements[0].props.content as
          undefined | { value: string }
      )?.value,
    ).toBe('Next A')
  })

  it('uses resolved element heights when laying out repeated tables', () => {
    const page = createPage(80, 120, 'Tables')
    page.id = 'table-page'
    const table = createElement('table', {
      bindings: { rows: 'rows' },
      height: 10,
      props: {
        ...tableElement.createProps(),
        columns: [{ align: 'left', title: 'Value', width: 1 }],
        heightMode: 'auto',
        rows: [],
      },
      width: 40,
      x: 5,
      y: 5,
    })
    page.elements = [table]
    const document: PrintDocument = {
      name: 'Repeated tables',
      pages: [page],
      repeatGroups: [
        {
          collection: 'items',
          columns: 1,
          direction: 'vertical',
          elementIds: [table.id],
          gapX: 0,
          gapY: 2,
          id: 'table-group',
          name: 'Tables',
          pageId: page.id,
          positionMode: 'fixed',
        },
      ],
      version: '1.0',
    }
    const result = expandDocument(document, {
      items: [
        { rows: [['short']] },
        {
          rows: Array.from({ length: 8 }, (_, index) => [`row-${index}`]),
        },
      ],
    })
    const tables = result.document.pages.flatMap((entry) =>
      entry.elements.filter((node) => node.type === 'table'),
    )
    expect(tables).toHaveLength(2)
    expect(tables[1].y).toBeGreaterThan(tables[0].y + tables[0].height - 0.001)
  })

  it('does not push a fixed-position repeat group out of the top margin', () => {
    const template = createTemplate(createNodes(), [{}])
    template.pages[0].margins = { bottom: 10, left: 0, right: 0, top: 20 }
    const result = expandDocument(template, {
      items: [{ name: 'A' }, { name: 'B' }],
      title: 'Header',
    })
    expect(
      result.document.pages.map(
        (page) =>
          page.elements.find(
            (node) =>
              (node.props.content as undefined | { value: string })?.value !==
              'Header',
          )?.y,
      ),
    ).toEqual([10, 10])
  })

  it.each(['fixed', 'flow'] as const)(
    'uses margins with %s repeat continuations',
    (positionMode) => {
      const template = createTemplate(createNodes(), [{ positionMode }])
      template.pages[0].margins = { bottom: 10, left: 5, right: 10, top: 5 }
      const original = JSON.stringify(template)
      const result = expandDocument(template, {
        items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
        title: 'Header',
      })
      expect(result.document.pages).toHaveLength(
        positionMode === 'flow' ? 2 : 3,
      )
      expect(
        result.document.pages.map(
          (page) =>
            page.elements.find(
              (node) =>
                (node.props.content as undefined | { value: string })?.value !==
                'Header',
            )?.y,
        ),
      ).toEqual(positionMode === 'flow' ? [10, 5] : [10, 10, 10])
      for (const page of result.document.pages) {
        expect(page.margins).toEqual(template.pages[0].margins)
        expect(page.margins).not.toBe(template.pages[0].margins)
        for (const node of page.elements) {
          expect(node.y + node.height).toBeLessThanOrEqual(50)
        }
      }
      expect(JSON.stringify(template)).toBe(original)
    },
  )

  it('reduces grid columns at the right margin', () => {
    const template = createTemplate(createNodes(), [
      { columns: 4, direction: 'grid' },
    ])
    template.pages[0].margins = { bottom: 0, left: 5, right: 20, top: 5 }
    const result = expandDocument(template, {
      items: [{ name: 'A' }, { name: 'B' }],
      title: 'Header',
    })
    expect(result.warnings[0]).toContain('1')
    expect(
      result.document.pages[0].elements.slice(1).map((node) => node.x),
    ).toEqual([5, 5])
  })

  it('moves the first flowing copy to a continuation when the first page is full', () => {
    const nodes = createNodes()
    nodes[1].y = 45
    const template = createTemplate(nodes, [{ positionMode: 'flow' }])
    template.pages[0].margins = { bottom: 10, left: 5, right: 5, top: 5 }
    const result = expandDocument(template, {
      items: [{ name: 'A' }],
      title: 'Header',
    })
    expect(result.document.pages[0].elements).toHaveLength(1)
    expect(result.document.pages[1].elements[0].y).toBe(5)
  })

  it('renders oversized repeat items by overflowing instead of throwing', () => {
    const nodes = createNodes()
    nodes[1].height = 55
    const template = createTemplate(nodes, [{ positionMode: 'flow' }])
    template.pages[0].margins = { bottom: 10, left: 5, right: 5, top: 5 }
    expect(() => expandDocument(template, { items: [{}] })).not.toThrow()
    nodes[1].height = 20
    nodes[1].width = 100
    const result = expandDocument(template, { items: [{}] })
    expect(result.document.pages[0].elements.some((node) => node.x === 5)).toBe(
      true,
    )
    expect(() => expandDocument(template, { items: [] })).not.toThrow()
  })

  it('paginates vertical copies without repeating static content or mutating the template', () => {
    const template = createTemplate(createNodes(), [{}])
    const original = JSON.stringify(template)
    const result = expandDocument(template, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      title: 'Header',
    })

    expect(result.warnings).toEqual([])
    expect(result.document.pages).toHaveLength(2)
    expect(
      result.document.pages.map((page) =>
        page.elements.map((node) => [
          (node.props.content as undefined | { value: string })?.value,
          node.y,
        ]),
      ),
    ).toEqual([
      [
        ['Header', 0],
        ['A:0', 10],
        ['B:1', 32],
      ],
      [['C:2', 10]],
    ])
    expect(result.document.pages[0].id).toBe(template.pages[0].id)
    expect(result.document.pages[1].id).not.toBe(template.pages[0].id)
    expect(result.document.pages[1].name).toBe('Page · 2')
    expect(result.document.pages[0].guides).toEqual(template.pages[0].guides)
    expect(result.document.pages[1].guides).toEqual([])
    expect(JSON.stringify(template)).toBe(original)
  })

  it('keeps ordinary static elements on their own page only', () => {
    const nodes = createNodes()
    const template = createTemplate(nodes, [{}])
    const result = expandDocument(template, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      title: 'Header',
    })

    expect(
      result.document.pages.map((page) =>
        page.elements.map(
          (node) =>
            (node.props.content as undefined | { value: string })?.value,
        ),
      ),
    ).toEqual([['Header', 'A:0', 'B:1'], ['C:2']])
  })

  it('uses configured margins without inferring them from static elements', () => {
    const nodes = createNodes()
    nodes[0].height = 8
    const template = createTemplate(nodes, [{ positionMode: 'flow' }])
    const result = expandDocument(template, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      title: 'Header',
    })
    const continuation = result.document.pages[1].elements

    expect(
      continuation.map(
        (node) => (node.props.content as undefined | { value: string })?.value,
      ),
    ).toEqual(['C:2'])
    expect(continuation[0].y).toBe(0)
  })

  it('limits grid columns by page width and paginates complete rows', () => {
    const template = createTemplate(createNodes(), [
      { columns: 4, direction: 'grid' },
    ])
    const items = ['A', 'B', 'C', 'D', 'E'].map((name) => {
      return { name }
    })
    const result = expandDocument(template, { items, title: 'Header' })

    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('2')
    expect(
      result.document.pages.map((page) =>
        page.elements
          .filter(
            (node) =>
              (node.props.content as undefined | { value: string })?.value !==
              'Header',
          )
          .map((node) => [node.x, node.y]),
      ),
    ).toEqual([
      [
        [5, 10],
        [27, 10],
        [5, 32],
        [27, 32],
      ],
      [[5, 10]],
    ])
  })

  it('continues subsequent groups below the previous group on its last page', () => {
    const nodes = createNodes()
    const second = createElement('text', {
      height: 5,
      props: { content: { format: 'plain', value: '{{ name }}' } },
      width: 10,
      y: 5,
    })
    nodes.push(second)
    const template = createTemplate(nodes, [
      {},
      { collection: 'others', elementIds: [second.id] },
    ])
    const result = expandDocument(template, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      others: [{ name: 'Next' }],
      title: 'Header',
    })

    expect(result.document.pages[1].elements.at(-1)).toMatchObject({
      props: { content: { format: 'plain', value: 'Next' } },
      y: 30,
    })
  })

  it('hides empty or invalid collections and reports only invalid collections', () => {
    const template = createTemplate(createNodes(), [{}])

    expect(expandDocument(template, { items: [] }).warnings).toEqual([
      expect.stringContaining('title'),
    ])
    const result = expandDocument(template, { title: 'Header' })
    expect(result.document.pages[0].elements).toHaveLength(1)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('items')
  })

  it('translates point geometry together with repeat copies', () => {
    const nodes = createNodes()
    const line = createElement('line', {
      height: 20,
      points: [
        { x: 5, y: 10 },
        { x: 25, y: 30 },
      ],
      width: 20,
      x: 5,
      y: 10,
    })
    const template = createTemplate([nodes[0], line], [{}])
    const result = expandDocument(template, {
      items: [{}, {}],
      title: 'Header',
    })

    expect(result.document.pages[0].elements[2].points).toEqual([
      { x: 5, y: 32 },
      { x: 25, y: 52 },
    ])
    expect(line.points).toEqual([
      { x: 5, y: 10 },
      { x: 25, y: 30 },
    ])
  })
})

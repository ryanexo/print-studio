import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FollowBlock, PrintDocument } from '../types'

import { registerBuiltinElements } from '../../elements'
import { createAnchor } from '../../elements/pen/geometry'
import * as textStyle from '../../elements/shared/text-style'
import { expandDocument } from '../document-expand'
import {
  createElement,
  createPage,
  createTemplate,
  deserializeDocument,
} from '../document-model'
import { elementRegistry } from '../element-registry'
import { getFollowBlockIssue } from '../follow-block'

beforeEach(registerBuiltinElements)
afterEach(() => vi.restoreAllMocks())

function fixture() {
  const page = createPage(100, 100)
  page.margins = { bottom: 10, left: 5, right: 5, top: 5 }
  const item = createElement('text', {
    height: 20,
    props: { text: '{{ name }}' },
    width: 30,
    x: 10,
    y: 10,
  })
  const footer = createElement('text', {
    height: 10,
    props: { text: 'Declaration' },
    width: 30,
    x: 10,
    y: 40,
  })
  page.elements = [item, footer]
  const block: FollowBlock = {
    elementIds: [footer.id],
    gap: 2,
    id: 'follow',
    name: 'Declaration',
    pageId: page.id,
    target: { id: 'repeat', kind: 'repeatGroup' },
  }
  const document: PrintDocument = {
    followBlocks: [block],
    name: 'Test',
    pages: [page],
    repeatGroups: [
      {
        collection: 'items',
        columns: 1,
        direction: 'vertical',
        elementIds: [item.id],
        gapX: 0,
        gapY: 0,
        id: 'repeat',
        name: 'Questions',
        pageId: page.id,
        positionMode: 'flow',
      },
    ],
    version: '1.0',
  }
  return { block, document, footer, item, page }
}

describe('follow blocks', () => {
  it.each([1, 40, 400])(
    'follows %s repeat items exactly once without mutating the template',
    (count) => {
      const { document } = fixture()
      const original = JSON.stringify(document)
      const output = expandDocument(document, {
        items: Array.from({ length: count }, () => {
          return { name: 'Question' }
        }),
      }).document
      const declarations = output.pages.flatMap((page, index) => {
        return page.elements
          .filter((node) => node.props.text === 'Declaration')
          .map((node) => {
            return { index, node }
          })
      })
      expect(declarations).toHaveLength(1)
      expect(declarations[0].index).toBe(output.pages.length - 1)
      expect(
        declarations[0].node.y + declarations[0].node.height,
      ).toBeLessThanOrEqual(90)
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it('moves all members together to the next page without carrying the gap', () => {
    const { block, document, footer, page } = fixture()
    const line = createElement('line', {
      height: 10,
      points: [
        { x: 50, y: 40 },
        { x: 60, y: 50 },
      ],
      width: 10,
      x: 50,
      y: 40,
    })
    page.elements.push(line)
    block.elementIds.push(line.id)
    block.gap = 15
    const output = expandDocument(document, {
      items: [{}, {}, {}, {}],
    }).document
    expect(output.pages).toHaveLength(2)
    expect(output.pages[0].elements).toHaveLength(4)
    const members = output.pages[1].elements
    expect(
      members.find((node) => node.props.text === footer.props.text)?.y,
    ).toBe(5)
    expect(members.find((node) => node.type === 'line')?.points).toEqual([
      { x: 50, y: 5 },
      { x: 60, y: 15 },
    ])
  })

  it('keeps page content once and materializes template content on every flow page', () => {
    const { document, item, page } = fixture()
    const master = createTemplate('Header', {
      height: 100,
      margins: page.margins,
      width: 100,
    })
    master.page.elements = [
      createElement('text', {
        height: 5,
        props: { text: '{{ $document.pageNumber }}/{{ $document.pageCount }}' },
      }),
    ]
    const title = createElement('text', { props: { text: 'Title' } })
    page.elements.unshift(title)
    page.templateId = master.id
    document.templates = [master]
    const original = JSON.stringify(document)
    const output = expandDocument(document, {
      items: [{}, {}, {}, {}, {}],
    }).document

    expect(output.pages).toHaveLength(2)
    expect(output.pages.map((entry) => entry.elements[0].props.text)).toEqual([
      '1/2',
      '2/2',
    ])
    expect(
      output.pages
        .flatMap((entry) => entry.elements)
        .filter((node) => node.id === title.id),
    ).toHaveLength(1)
    expect(
      output.pages[1].elements.find((node) => node.id === item.id)?.y,
    ).toBe(5)
    expect(JSON.stringify(document)).toBe(original)
  })

  it('uses an empty repeat group logical start', () => {
    const { document } = fixture()
    const output = expandDocument(document, { items: [] }).document
    expect(output.pages[0].elements[0].y).toBe(12)
  })

  it('supports chains independent of block declaration order', () => {
    const { document, page } = fixture()
    const signature = createElement('text', {
      height: 5,
      props: { text: 'Signature' },
      width: 30,
      x: 10,
      y: 70,
    })
    page.elements.push(signature)
    document.followBlocks = [
      {
        elementIds: [signature.id],
        gap: 3,
        id: 'signature',
        name: 'Signature',
        pageId: page.id,
        target: { id: 'follow', kind: 'followBlock' },
      },
      ...(document.followBlocks ?? []),
    ]
    const output = expandDocument(document, { items: [{}] }).document
    expect(output.pages[0].elements.map((node) => node.y)).toEqual([10, 32, 45])
  })

  it('follows the actual final table fragment', () => {
    const { block, document, page } = fixture()
    const table = createElement('table', {
      bindings: { rows: 'items' },
      props: {
        columns: [{ bind: 'name', title: 'Name', width: 1 }],
        heightMode: 'auto',
        pagination: {
          crossPage: true,
          fixedRows: true,
          positionMode: 'flow',
          repeatHeader: true,
          rowsPerPage: 3,
        },
      },
      width: 70,
      x: 10,
      y: 10,
    })
    page.elements[0] = table
    document.repeatGroups = []
    block.target = { id: table.id, kind: 'element' }
    const output = expandDocument(document, {
      items: Array.from({ length: 8 }, () => {
        return { name: 'Row' }
      }),
    }).document
    expect(output.pages).toHaveLength(3)
    const last = output.pages[2].elements
    const fragment = last.find((node) => node.type === 'table')
    if (!fragment) {
      throw new Error('Missing table fragment')
    }
    expect(
      last.find((node) => node.props.text === 'Declaration')?.y,
    ).toBeCloseTo(fragment.y + fragment.height + 2)
  })

  it('rejects cycles', () => {
    const { block, document } = fixture()
    block.target = { id: block.id, kind: 'followBlock' }
    expect(getFollowBlockIssue(document, block)).toBe('cycle')
    expect(() => expandDocument(document, {})).toThrow()
  })

  it('renders oversized or wider-than-body follow blocks without throwing', () => {
    const { block, document, footer } = fixture()
    block.target = { id: 'repeat', kind: 'repeatGroup' }
    footer.height = 120
    footer.x = 0
    footer.width = 500
    const output = expandDocument(document, { items: [] }).document
    const placed = output.pages
      .flatMap((page) => page.elements)
      .find((node) => node.id === footer.id)
    expect(placed).toMatchObject({ width: 500, x: 0 })
  })

  it.each(['disabled', 'empty'] as const)(
    'moves an unsplit table as a whole when pagination is %s',
    (mode) => {
      const { block, document, footer, page } = fixture()
      const table = createElement('table', {
        height: 30,
        props: {
          heightMode: 'fixed',
          pagination: { crossPage: false },
        },
        width: 70,
        x: 10,
        y: 80,
      })
      if (mode === 'empty') {
        const definition = elementRegistry.get('table')
        if (!definition) {
          throw new Error('Missing table definition')
        }
        vi.spyOn(definition, 'paginate').mockReturnValue([])
      }
      page.elements[0] = table
      document.repeatGroups = []
      block.target = { id: table.id, kind: 'element' }
      const original = JSON.stringify(document)

      const output = expandDocument(document, {}).document

      expect(output.pages).toHaveLength(2)
      expect(output.pages[1].elements).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ height: 30, id: table.id, y: 5 }),
          expect.objectContaining({ id: footer.id, y: 37 }),
        ]),
      )
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it('uses the bottom of the last incomplete grid row and retains layer order', () => {
    const { document, footer, item, page } = fixture()
    const group = document.repeatGroups?.[0]
    if (!group) {
      throw new Error('Missing repeat group')
    }
    group.direction = 'grid'
    group.columns = 2
    group.gapX = 2
    const background = createElement('rect', { height: 5, width: 5 })
    page.elements = [background, footer, item]
    const output = expandDocument(document, { items: [{}, {}, {}] }).document
    const nodes = output.pages[0].elements
    expect(nodes.map((node) => node.id)).toEqual([
      background.id,
      footer.id,
      item.id,
      item.id,
      item.id,
    ])
    expect(nodes.find((node) => node.id === footer.id)?.y).toBe(52)
  })

  it('uses continuation margins and resolves variables after the final page count', () => {
    const { block, document, footer, page } = fixture()
    const template = createTemplate('Facing', { height: 100, width: 100 })
    template.page.margins = { bottom: 10, left: 5, right: 5, top: 5 }
    template.facingPages = true
    template.evenPage = createPage(100, 100, 'Even', {
      margins: { bottom: 20, left: 5, right: 5, top: 20 },
    })
    document.templates = [template]
    page.templateId = template.id
    block.gap = 5
    footer.props.text = '{{ $document.pageNumber }}/{{ $document.pageCount }}'
    const output = expandDocument(document, {
      items: [{}, {}, {}, {}],
    }).document
    expect(output.pages).toHaveLength(2)
    expect(output.pages[1].elements[0]).toMatchObject({
      props: { text: '2/2' },
      y: 20,
    })
  })

  it('allows exact fits and rejects cross-page targets', () => {
    const { block, document, footer } = fixture()
    footer.height = 18
    expect(
      expandDocument(document, { items: [{}, {}, {}] }).document.pages,
    ).toHaveLength(1)
    const otherPage = createPage(100, 100)
    const target = createElement('rect')
    otherPage.elements = [target]
    document.pages.push(otherPage)
    block.target = { id: target.id, kind: 'element' }
    expect(() => expandDocument(document, {})).toThrow('跨页面')
  })

  it('places independent followers at the same anchor instead of implicitly chaining', () => {
    const { document, page } = fixture()
    const second = createElement('text', { height: 5, width: 10, x: 60, y: 40 })
    page.elements.push(second)
    document.followBlocks = [
      ...(document.followBlocks ?? []),
      {
        elementIds: [second.id],
        gap: 2,
        id: 'second',
        name: 'Second',
        pageId: page.id,
        target: { id: 'repeat', kind: 'repeatGroup' },
      },
    ]
    const nodes = expandDocument(document, { items: [{}] }).document.pages[0]
      .elements
    expect(nodes.filter((node) => node.y === 32)).toHaveLength(2)
  })

  it('round trips valid references and prunes broken references on import', () => {
    const { block, document } = fixture()
    expect(
      deserializeDocument(JSON.parse(JSON.stringify(document))).document
        .followBlocks,
    ).toEqual([block])
    block.target.id = 'missing'
    expect(deserializeDocument(document).document.followBlocks).toEqual([])
  })

  it('measures bound auto-height declarations before deciding whether to continue', () => {
    const { document, footer, page } = fixture()
    const measure = vi
      .spyOn(textStyle, 'measureTextHeightMm')
      .mockReturnValue(25)
    const measured = createElement('text', {
      props: {
        ...footer.props,
        autoHeight: true,
        fontSize: 12,
        lineHeight: 1.2,
        text: '{{ declaration }}',
      },
      width: 30,
      x: 10,
      y: 40,
    })
    page.elements[1] = { ...measured, id: footer.id }
    const output = expandDocument(document, {
      declaration:
        'First line\nSecond line\nThird line\nFourth line\nFifth line',
      items: [{}, {}, {}],
    }).document
    expect(output.pages).toHaveLength(2)
    expect(output.pages[1].elements[0].height).toBeGreaterThan(18)
    expect(output.pages[1].elements[0].y).toBe(5)
    expect(measure).toHaveBeenCalledWith(
      'First line\nSecond line\nThird line\nFourth line\nFifth line',
      expect.anything(),
      30,
    )
  })

  it('follows table padding and the final summary rather than the last data row', () => {
    const { block, document, page } = fixture()
    const table = createElement('table', {
      bindings: { rows: 'items' },
      props: {
        columns: [{ bind: 'name', title: 'Name', width: 1 }],
        heightMode: 'auto',
        pagination: {
          crossPage: true,
          fillEmptyRows: true,
          fixedRows: true,
          positionMode: 'flow',
          rowsPerPage: 3,
        },
        summary: {
          columns: {},
          enabled: true,
          position: 'bottom',
          scope: 'lastPage',
        },
      },
      width: 70,
      x: 10,
      y: 10,
    })
    page.elements[0] = table
    document.repeatGroups = []
    block.target = { id: table.id, kind: 'element' }
    const output = expandDocument(document, {
      items: Array.from({ length: 8 }, () => {
        return { name: 'Row' }
      }),
    }).document
    const nodes = output.pages.at(-1)?.elements ?? []
    const fragment = nodes.find((node) => node.type === 'table')
    if (!fragment) {
      throw new Error('Missing table fragment')
    }
    expect(fragment.props.rows).toHaveLength(3)
    expect(fragment.props.summary).toMatchObject({ enabled: true })
    expect(
      nodes.find((node) => node.props.text === 'Declaration')?.y,
    ).toBeCloseTo(fragment.y + fragment.height + 2)
  })

  it('places a follow target below the previous repeat using its painted top', () => {
    const { block, document, footer, page } = fixture()
    page.elements[0].height = 35
    const pen = createElement('pen-path', {
      height: 20,
      props: {
        anchors: [createAnchor({ x: 0, y: 5 }), createAnchor({ x: 20, y: 5 })],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      rotation: 90,
      width: 20,
      x: 15,
      y: 40,
    })
    page.elements.push(pen)
    block.target = { id: pen.id, kind: 'element' }

    const result = expandDocument(document, { items: [{ name: 'Item' }] })
    expect(result.warnings).toEqual([])
    expect(result.document.pages).toHaveLength(1)
    const nodes = result.document.pages[0].elements
    expect(nodes.find((node) => node.id === pen.id)?.y).toBe(47)
    expect(nodes.find((node) => node.id === footer.id)?.y).toBe(71)
  })

  it('uses rotated target bounds and preserves point coordinates on continuation', () => {
    const { block, document, item, page } = fixture()
    document.repeatGroups = []
    item.rotation = 90
    item.height = 10
    item.width = 30
    item.y = 80
    page.elements[0] = item
    block.target = { id: item.id, kind: 'element' }
    const output = expandDocument(document, {}).document
    expect(output.pages).toHaveLength(2)
    expect(output.pages[1].elements[0].y).toBe(15)
    expect(output.pages[1].elements[1].y).toBe(37)
  })
})

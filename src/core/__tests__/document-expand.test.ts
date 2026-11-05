import { beforeEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '@/elements'

import type { ElementNode, PrintDocument, RepeatGroup } from '../types'

import { expandDocument } from '../document-expand'
import { createElement, createPage } from '../document-model'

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
      props: { text: '{{ title }}' },
      y: 0,
    }),
    createElement('text', {
      height: 20,
      props: { text: '{{ name }}:{{ $index }}' },
      width: 20,
      x: 5,
      y: 10,
    }),
  ]
}

describe('document expansion', () => {
  it('paginates vertical copies, repeats static content and preserves the template', () => {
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
        page.elements.map((node) => [node.props.text, node.y]),
      ),
    ).toEqual([
      [
        ['Header', 0],
        ['A:0', 10],
        ['B:1', 32],
      ],
      [
        ['Header', 0],
        ['C:2', 10],
      ],
    ])
    expect(result.document.pages[0].id).toBe(template.pages[0].id)
    expect(result.document.pages[1].id).not.toBe(template.pages[0].id)
    expect(result.document.pages[1].name).toBe('Page · 2')
    expect(result.document.pages[0].guides).toEqual(template.pages[0].guides)
    expect(result.document.pages[1].guides).toEqual([])
    expect(JSON.stringify(template)).toBe(original)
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
        page.elements.slice(1).map((node) => [node.x, node.y]),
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
      props: { text: '{{ name }}' },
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
      props: { text: 'Next' },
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

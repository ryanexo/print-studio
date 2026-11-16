// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PdfElementContext } from '@/core/element-registry'
import type { TextContent } from '@/core/render/rich-text'

import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '@/core/data-context'
import { expandDocument } from '@/core/document-expand'
import { createElement, createPage } from '@/core/document-model'
import { registerBuiltinElements } from '@/elements'

import type { TextProps } from '../shared/text-style'

import { textElement } from '../definitions/text-element'
import { layoutText } from '../shared/text-style'

beforeEach(registerBuiltinElements)

function rich(): TextContent {
  return {
    format: 'rich',
    value:
      '<p><strong style="color:#f00;font-size:20pt">{{ amount }}</strong></p>' +
      '<ol start="7">' +
      Array.from({ length: 12 }, (_, index) => {
        return '<li><em>Item ' + index + '</em></li>'
      }).join('') +
      '</ol>',
  }
}

function textOf(props: Record<string, unknown>, width: number): string {
  return layoutText(props as unknown as TextProps, width)
    .lines.flatMap((line) => line.runs)
    .map((run) => run.text)
    .join('')
}

describe('text rich content integration', () => {
  it('serializes oversized image pagination scales and retains content on continuation pages', () => {
    const node = createElement('text', {
      props: {
        content: {
          format: 'rich',
          value:
            '<p>Before</p><img src="/large.png" style="width:40mm;height:200mm"><p>After</p>',
        },
        padding: 1,
        paginate: true,
      },
      width: 50,
    })
    const page = {
      height: 60,
      margins: { bottom: 5, left: 5, right: 5, top: 5 },
      width: 100,
    }
    const chunks = textElement.paginate?.({
      node,
      page,
      props: node.props,
      warnings: new WarningCollector(),
    })
    expect(chunks?.length).toBeGreaterThan(1)
    const restored = JSON.parse(JSON.stringify(chunks)) as NonNullable<
      typeof chunks
    >
    const images = (restored ?? []).flatMap((chunk) => {
      const layout = layoutText(chunk.props as unknown as TextProps, node.width)
      expect(layout.height + 2).toBeCloseTo(chunk.height)
      return layout.lines.flatMap((line) =>
        line.runs.filter((run) => run.image),
      )
    })
    expect(images).toHaveLength(1)
    expect(images[0].height).toBeCloseTo(48)
    expect(images[0].width).toBeCloseTo(9.6)
    expect(images[0].y).toBeCloseTo(0)
    expect(node.props.fragment).toBeUndefined()
  })
  it('resolves numeric bindings as text and collects marked fonts without mutating the template', () => {
    const node = createElement('text', { props: { content: rich() } })
    const original = JSON.stringify(node)
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(
      node,
      createDataContext({ amount: 0 }),
      warnings,
    )
    expect(textOf(resolved.props, node.width)).toContain('07.Item 0')
    expect(
      textElement.getResources?.({ node: resolved, props: resolved.props })
        .fonts,
    ).toContainEqual(expect.objectContaining({ text: '0', weight: '700' }))
    expect(JSON.stringify(node)).toBe(original)
    expect(warnings.list()).toEqual([])
  })

  it('preserves every line and list marker across facing pages and serializable fragments', () => {
    const node = createElement('text', {
      props: { content: rich(), padding: 2, paginate: true },
      width: 70,
      y: 25,
    })
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(
      node,
      createDataContext({ amount: 42 }),
      warnings,
    )
    const first = {
      height: 60,
      margins: { bottom: 5, left: 5, right: 5, top: 5 },
      width: 100,
    }
    const next = { ...first, height: 45, margins: { ...first.margins, top: 8 } }
    const original = JSON.stringify(resolved)
    const chunks = textElement.paginate?.({
      getPage: (index) => (index ? next : first),
      node: resolved,
      page: first,
      props: resolved.props,
      warnings,
    })
    expect(chunks?.length).toBeGreaterThan(2)
    const decoded = JSON.parse(JSON.stringify(chunks)) as NonNullable<
      typeof chunks
    >
    expect(
      decoded?.map((chunk) => textOf(chunk.props, node.width)).join(''),
    ).toBe(textOf(resolved.props, node.width))
    for (const [index, chunk] of (decoded ?? []).entries()) {
      expect(chunk.y).toBe(index ? 8 : 25)
      expect(chunk.height + (chunk.y ?? 0)).toBeLessThanOrEqual(
        index ? 40.000001 : 55.000001,
      )
      const layout = layoutText(chunk.props as unknown as TextProps, node.width)
      expect(layout.lines[0].y).toBe(0)
    }
    expect(JSON.stringify(resolved)).toBe(original)
  })

  it('expands pages and passes the same fragment layout to HTML and PDF', () => {
    const page = createPage(100, 50)
    page.elements = [
      createElement('text', {
        props: { content: rich(), padding: 1, paginate: true },
        width: 75,
      }),
    ]
    const template = { name: 'Rich', pages: [page], version: '1.0' }
    const result = expandDocument(template, { amount: 12 })
    expect(result.warnings).toEqual([])
    expect(result.document.pages.length).toBeGreaterThan(1)
    for (const output of result.document.pages) {
      const node = output.elements[0]
      const layout = layoutText(node.props as unknown as TextProps, node.width)
      const context = {
        document: result.document,
        node,
        page: output,
        props: node.props,
      }
      expect(textElement.toHtml(context)).toContain('rich-text__layout')
      const richText = vi.fn()
      textElement.toPdf({
        ...context,
        draw: { rect: vi.fn(), richText },
      } as unknown as PdfElementContext)
      expect(richText).toHaveBeenCalledWith(
        layout,
        expect.objectContaining({ width: 73, x: 1 }),
      )
    }
    expect(template.pages).toHaveLength(1)
  })

  it('keeps disabled pagination static in a page with follow blocks', () => {
    const page = createPage(100, 100)
    const a = createElement('text', { height: 20, y: 5 })
    const b = createElement('text', { height: 20, y: 5 })
    const footer = createElement('text', { height: 10, y: 40 })
    page.elements = [a, b, footer]
    const result = expandDocument(
      {
        followBlocks: [
          {
            elementIds: [footer.id],
            gap: 2,
            id: 'follow',
            name: 'Follow',
            pageId: page.id,
            target: { id: a.id, kind: 'element' },
          },
        ],
        name: 'Static',
        pages: [page],
        version: '1.0',
      },
      {},
    )
    expect(
      result.document.pages[0].elements.find((node) => node.id === b.id)?.y,
    ).toBe(5)
  })

  it.each(['plain', 'rich'] as const)(
    'reports unsupported deferred document variables in %s content',
    (format) => {
      const page = createPage(100, 50)
      page.elements = [
        createElement('text', {
          props: {
            content: { format, value: '{{ $document.pageCount }}' },
            paginate: true,
          },
        }),
      ]
      const result = expandDocument(
        { name: 'Variables', pages: [page], version: '1.0' },
        {},
      )
      expect(result.warnings).toHaveLength(1)
      expect(result.document.pages[0].elements).toHaveLength(0)
    },
  )

  it('rejects non-string content and keeps rich editing out of the plain inline editor', () => {
    expect(() =>
      createElement('text', {
        props: {
          content: { format: 'rich', value: { children: [], type: 'doc' } },
        },
      }),
    ).toThrow()
    const node = createElement('text', { props: { content: rich() } })
    expect(textElement.inlineEditable?.enabled?.(node)).toBe(false)
  })
})

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PdfElementContext } from '@/core/element-registry'

import { createElement, createPage } from '@/core/document-model'
import { registerBuiltinElements } from '@/elements'

import type { TableProps } from '../table/table-style'

import { tableElement } from '../definitions/table-element'
import { buildTableLayout } from '../table/table-layout'

beforeEach(registerBuiltinElements)

function fixture(richText: boolean) {
  const page = createPage()
  const node = createElement('table', {
    props: {
      columns: [{ align: 'left', title: '<b>Header</b>', width: 1 }],
      richText,
      rows: [['<p><em style="color:#f00;font-size:20pt">Body</em></p>']],
      summary: {
        columns: { '0': { text: '<u>Total</u>', type: 'text' } },
        enabled: true,
      },
    },
    width: 60,
  })
  return {
    document: { name: 'Rich table', pages: [page], version: '1.0' },
    node,
    page,
    props: node.props,
  }
}

describe('table HTML content', () => {
  it('renders HTML only when enabled and preserves all source strings', () => {
    const rich = fixture(true)
    const before = JSON.stringify(rich.node)
    const html = tableElement.toHtml(rich)
    const host = document.createElement('div')
    host.innerHTML = html
    expect(host.textContent).toBe('HeaderBodyTotal')
    expect(host.querySelectorAll('.rich-text__layout')).toHaveLength(3)
    expect(html).toContain('font-style: italic')
    expect(html).toContain('color: #ff0000')
    expect(JSON.stringify(rich.node)).toBe(before)
    const plain = tableElement.toHtml(fixture(false))
    expect(plain).toContain('&lt;b&gt;Header&lt;/b&gt;')
    expect(plain).not.toContain('rich-text__layout')
  })

  it('uses rich font resources, natural row heights and the shared PDF path', () => {
    const rich = fixture(true)
    const fonts = tableElement.getResources?.(rich).fonts
    expect(fonts).toContainEqual(
      expect.objectContaining({
        style: 'italic',
        text: 'Body',
        weight: '400',
      }),
    )
    const richLayout = buildTableLayout(rich.props as unknown as TableProps, {
      elementHeightMm: 40,
      elementWidthMm: 60,
    })
    const plain = fixture(false)
    const plainLayout = buildTableLayout(plain.props as unknown as TableProps, {
      elementHeightMm: 40,
      elementWidthMm: 60,
    })
    expect(
      richLayout.rows.find((row) => row.kind === 'body')?.heightMm,
    ).toBeGreaterThan(
      plainLayout.rows.find((row) => row.kind === 'body')?.heightMm ?? 0,
    )
    const richText = vi.fn()
    const text = vi.fn()
    tableElement.toPdf({
      ...rich,
      draw: { line: vi.fn(), rect: vi.fn(), richText, text },
    } as unknown as PdfElementContext)
    expect(richText).toHaveBeenCalledTimes(3)
    expect(text).not.toHaveBeenCalled()
  })

  it('keeps other cells when pasted HTML exceeds the parsing limit', () => {
    const rich = fixture(true)
    const props = rich.props as unknown as TableProps
    const source = `${'<div>'.repeat(40)}Invalid${'</div>'.repeat(40)}`
    props.rows = [[source], ['<b>Valid</b>']]
    const onWarning = vi.fn()
    const layout = buildTableLayout(props, {
      elementHeightMm: 40,
      elementWidthMm: 60,
      onWarning,
    })
    const bodyRows = layout.rows.filter((row) => row.kind === 'body')

    expect(bodyRows[0].cells[0]).toMatchObject({ blank: true, text: '' })
    expect(bodyRows[1].cells[0].text).toBe('<b>Valid</b>')
    expect(onWarning).toHaveBeenCalledTimes(1)
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('body:0:0'))
    expect(props.rows[0][0]).toBe(source)
  })
})

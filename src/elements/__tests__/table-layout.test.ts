import { describe, expect, it } from 'vitest'

import { ptToMm, PX_PER_MM } from '@/core/units'

import type { TableProps } from '../shared/table-style'

import { tableElement } from '../definitions/table-element'
import { splitTableChunks } from '../shared/table-layout'
import { renderTableHtml } from '../shared/table-render'
import {
  resolveRowHeightMm,
  resolveTableBorderHeightMm,
  resolveTableNaturalHeightMm,
  TABLE_LINE_HEIGHT,
} from '../shared/table-style'

function createProps(): TableProps {
  return tableElement.createProps() as unknown as TableProps
}

describe('table border sizing', () => {
  it('renders a configurable opaque background across the table container', () => {
    const props = createProps()
    expect(props.background).toBe('#ffffff')
    props.background = '#ffeecc'
    const html = renderTableHtml(props, {
      elementHeightMm: 30,
      elementWidthMm: 120,
    })
    expect(html).toContain(
      '<div style="width:100%;height:100%;overflow:hidden;background: #ffeecc">',
    )
    props.background = 'transparent'
    expect(
      renderTableHtml(props, { elementHeightMm: 30, elementWidthMm: 120 }),
    ).toContain('background: transparent')
  })

  it('reserves at least one CSS pixel for visible horizontal borders', () => {
    const props = createProps()
    const contentHeight =
      ptToMm(props.fontSize) * TABLE_LINE_HEIGHT + props.padding * 2

    expect(resolveTableBorderHeightMm(props)).toBe(1 / PX_PER_MM)
    expect(resolveRowHeightMm(props)).toBeCloseTo(contentHeight + 1 / PX_PER_MM)
    expect(resolveTableNaturalHeightMm(props, props.rows.length)).toBeCloseTo(
      resolveRowHeightMm(props) * 3 + 1 / PX_PER_MM,
    )
  })

  it('accounts for independently configured thick horizontal borders', () => {
    const props = createProps()
    props.borders.bottom = { color: '#000000', style: 'solid', width: 2 }

    expect(resolveTableBorderHeightMm(props)).toBe(2)
    expect(resolveTableNaturalHeightMm(props, 2)).toBeCloseTo(
      resolveRowHeightMm(props) * 3 + 2,
    )
  })

  it('does not reserve space for transparent borders', () => {
    const props = createProps()
    props.borders.inner.color = 'transparent'
    props.borders.outer.color = 'transparent'

    expect(resolveTableBorderHeightMm(props)).toBe(0)
  })

  it('reserves collapsed perimeter borders in fixed-height HTML', () => {
    const props = createProps()
    props.heightMode = 'fixed'
    const html = renderTableHtml(props, {
      elementHeightMm: 30,
      elementWidthMm: 120,
    })

    expect(html).toContain('height: calc(100% - 1.000px)')
    expect(html).toContain('overflow:hidden')
  })

  it('includes border space in pagination capacity and chunk heights', () => {
    const props = createProps()
    props.rows = [['A'], ['B'], ['C'], ['D']]
    const pageHeight = resolveTableNaturalHeightMm(props, 2)
    const chunks = splitTableChunks(props, pageHeight)

    expect(chunks).toHaveLength(2)
    for (const chunk of chunks ?? []) {
      expect(chunk.rows).toHaveLength(2)
      expect(chunk.heightMm).toBeCloseTo(pageHeight, 3)
    }
  })
})

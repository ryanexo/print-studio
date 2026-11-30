// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { HtmlElementContext } from '../../core/element-registry'
import type { ElementNode } from '../../core/types'

import EllipsePreview from '../../designer/components/previews/ellipse-preview.vue'
import LinePreview from '../../designer/components/previews/line-preview.vue'
import { ellipseElement } from '../definitions/ellipse-element'
import { lineElement } from '../definitions/line-element'
import { lineGeometryStyle } from '../shared/line-style'

describe('CSS shape rendering', () => {
  it.each([
    [
      { x: 12, y: 22 },
      { x: 198, y: 22 },
    ],
    [
      { x: 12, y: 22 },
      { x: 12, y: 32 },
    ],
    [
      { x: 15, y: 26 },
      { x: 12, y: 22 },
    ],
    [
      { x: 12, y: 26 },
      { x: 15, y: 22 },
    ],
  ])('maps line endpoints at any direction and zoom', (first, second) => {
    const node = {
      height: Math.abs(second.y - first.y),
      points: [first, second],
      props: { color: '#123456', dash: 'dashed', strokeWidth: 0.4 },
      width: Math.abs(second.x - first.x),
      x: Math.min(first.x, second.x),
      y: Math.min(first.y, second.y),
    } as unknown as ElementNode
    const style = lineGeometryStyle(node, 4, 'px')
    const angle = Number.parseFloat(style.transform.slice(7))
    const length = Number.parseFloat(style.width)
    expect(
      Number.parseFloat(style.left) + length * Math.cos(angle),
    ).toBeCloseTo((second.x - node.x) * 4)
    expect(Number.parseFloat(style.top) + length * Math.sin(angle)).toBeCloseTo(
      (second.y - node.y) * 4,
    )
    const html = lineElement.toHtml({
      node,
      props: node.props,
    } as HtmlElementContext)
    expect(html).not.toContain('<svg')
    expect(html).toContain('border-top-style: dashed')
    const wrapper = mount(LinePreview, { props: { node, pxPerMm: 4 } })
    expect((wrapper.element as HTMLElement).style.width).toBe(style.width)
    expect(wrapper.element.lastElementChild?.getAttribute('style')).toContain(
      'pointer-events: auto',
    )
  })

  it('renders ellipse borders and fill consistently in preview and output', () => {
    const node = {
      height: 20,
      props: {
        dash: 'solid',
        fill: '#abcdef',
        stroke: '#123456',
        strokeWidth: 0.4,
      },
      width: 50,
    } as unknown as ElementNode
    const html = ellipseElement.toHtml({
      node,
      props: node.props,
    } as HtmlElementContext)
    const container = document.createElement('div')
    container.innerHTML = html
    const output = container.firstElementChild as HTMLElement
    expect(output.style.borderRadius).toBe('50%')
    expect(output.style.borderWidth).toBe('0.4mm')
    const wrapper = mount(EllipsePreview, { props: { node, pxPerMm: 4 } })
    expect((wrapper.element as HTMLElement).style.borderRadius).toBe('50%')
    expect((wrapper.element as HTMLElement).style.borderWidth).toBe('1.6px')
  })
})

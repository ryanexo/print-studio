// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { HtmlElementContext } from '../../core/element-registry'
import type { ElementNode } from '../../core/types'

import RectPreview from '../../designer/components/previews/rect-preview.vue'
import { rectElement } from '../definitions/rect-element'

describe('rectangle rendering', () => {
  it('uses matching inset CSS borders for preview and HTML at different zooms', async () => {
    const node = {
      height: 20,
      props: {
        dash: 'solid',
        fill: '#ffffff',
        radius: 2,
        stroke: '#000000',
        strokeWidth: 0.4,
      },
      width: 200,
    } as unknown as ElementNode
    const html = rectElement.toHtml({
      node,
      props: node.props,
    } as HtmlElementContext)
    const container = document.createElement('div')
    container.innerHTML = html
    const output = container.firstElementChild as HTMLElement
    expect(output.tagName).toBe('DIV')
    expect(output.style.borderWidth).toBe('0.4mm')
    expect(output.style.borderRadius).toBe('2.2mm')
    expect(output.style.boxSizing).toBe('border-box')

    const wrapper = mount(RectPreview, { props: { node, pxPerMm: 4 } })
    const preview = wrapper.element as HTMLElement
    expect(preview.style.borderWidth).toBe('1.6px')
    expect(preview.style.borderRadius).toBe('8.8px')
    await wrapper.setProps({ pxPerMm: 2 })
    expect(preview.style.borderWidth).toBe('0.8px')
    expect(preview.style.borderRadius).toBe('4.4px')
  })

  it.each(['solid', 'dashed', 'dotted'])(
    'preserves %s border style and transparent fill',
    (dash) => {
      const props = {
        dash,
        fill: 'transparent',
        radius: 0,
        stroke: '#123456',
        strokeWidth: 0.3,
      }
      const html = rectElement.toHtml({
        props,
      } as unknown as HtmlElementContext)
      const container = document.createElement('div')
      container.innerHTML = html
      const element = container.firstElementChild as HTMLElement
      expect(element.style.borderStyle).toBe(dash)
      expect(element.style.backgroundColor).toBe('transparent')
    },
  )
})

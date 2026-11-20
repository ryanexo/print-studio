import { describe, expect, it } from 'vitest'

import { createElement, deserializeDocument } from '@/core/document-model'
import { normalizeElementProps } from '@/core/element-props'
import { ElementRegistry } from '@/core/element-registry'
import { rectElement } from '@/elements/definitions/rect-element'

describe('element property defaults', () => {
  it('shares defaults and nested normalization between creation and import', () => {
    const definition = {
      ...rectElement,
      createProps() {
        return {
          enabled: true,
          label: 'Default',
          opacity: 1,
          settings: { gap: 2 },
        }
      },
      normalizeProps(props: Record<string, unknown>) {
        const settings = props.settings as { gap?: number; spacing?: number }
        return { ...props, settings: { gap: 2, ...settings } }
      },
    }
    const elements = new ElementRegistry()
    elements.register(definition)
    const props = {
      enabled: false,
      label: '',
      opacity: 0,
      settings: { spacing: 3 },
      stroke: undefined,
    }
    const source = structuredClone(props)
    const normalized = normalizeElementProps(definition, props)
    expect(normalized).toEqual({
      enabled: false,
      label: '',
      opacity: 0,
      settings: { gap: 2, spacing: 3 },
    })
    const node = createElement('rect', { props }, elements)
    const imported = deserializeDocument(
      { pages: [{ elements: [{ props, type: 'rect' }] }] },
      elements,
    )
    expect(node.props).toEqual(normalized)
    expect(imported.document.pages[0].elements[0].props).toEqual(normalized)
    expect(props).toEqual(source)
    expect(normalizeElementProps(definition, normalized)).toEqual(normalized)
  })
})

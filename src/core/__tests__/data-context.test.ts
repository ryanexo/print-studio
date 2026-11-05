import { afterEach, describe, expect, it } from 'vitest'

import { renderPrintTemplate } from '@/parser'

import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '../data-context'
import { createElement } from '../document-model'
import { defineElement, elementRegistry } from '../element-registry'

afterEach(() => {
  elementRegistry.unregister('custom-binding')
})

describe('element binding capabilities', () => {
  it('resolves custom bindings without element type branches', () => {
    elementRegistry.register(
      defineElement({
        createProps: () => {
          return { caption: '{{ title }}', output: '' }
        },
        defaultSize: { height: 10, width: 10 },
        icon: 'rect',
        inspectorSections: [],
        label: 'Custom',
        order: 100,
        resolveBindings: ({ context, node }) => {
          return {
            props: { ...node.props, output: context.root.literal },
            skipKeys: new Set(['output']),
          }
        },
        toHtml: () => '',
        toPdf: () => {},
        type: 'custom-binding',
      }),
    )
    const node = createElement('custom-binding')
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(
      node,
      createDataContext({
        literal: '{{ untouched }}',
        title: 'Resolved',
      }),
      warnings,
    )

    expect(resolved.props).toEqual({
      caption: 'Resolved',
      output: '{{ untouched }}',
    })
    expect(node.props.caption).toBe('{{ title }}')
    expect(warnings.list()).toEqual([])
  })

  it('preserves table binding, column guessing and literal cell contents', () => {
    const node = createElement('table', {
      bindings: { rows: 'items' },
      props: {
        columns: [{ title: 'NAME' }, { bind: 'quantity', title: 'Count' }],
        rows: [['design', '0']],
      },
    })
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(
      node,
      createDataContext({
        items: [{ name: '{{ literal }}', quantity: 2 }],
      }),
      warnings,
    )

    expect(resolved.props.rows).toEqual([['{{ literal }}', '2']])
    expect(node.props.rows).toEqual([['design', '0']])
    expect(warnings.list()).toEqual([])
  })

  it('keeps design rows and reports invalid collections', () => {
    const node = createElement('table', { bindings: { rows: 'missing' } })
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(node, createDataContext({}), warnings)

    expect(resolved.props.rows).toEqual(node.props.rows)
    expect(warnings.list()).toHaveLength(1)
    expect(warnings.list()[0]).toContain('missing')
  })

  it('imports and uses the parser without Vue components or a DOM', async () => {
    const { html } = await renderPrintTemplate(
      {
        name: 'Standalone',
        pages: [
          {
            background: '#ffffff',
            elements: [
              createElement('text', {
                props: { fontSize: 12, text: '{{ title }}' },
              }),
            ],
            guides: [],
            height: 100,
            id: 'page',
            name: 'Page',
            width: 100,
          },
        ],
        version: '1.0',
      },
      { title: 'Standalone output' },
    )

    expect(html).toContain('Standalone output')
  })
})

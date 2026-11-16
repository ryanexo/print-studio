import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PrintDocument } from '@/core/types'

import { createElement, createPage } from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

import { createPrinter } from '../print-renderer'

registerBuiltinElements()

const instances: ReturnType<typeof createPrinter>[] = []

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose()
  }
})

function fixture(): PrintDocument {
  const page = createPage()
  page.elements.push(
    createElement('text', {
      props: { content: { format: 'plain', value: '{{ order.number }}' } },
    }),
  )
  return { name: 'Order', pages: [page], version: '1.0' }
}

describe('print renderer runtime', () => {
  it('renders actual input without changing the saved template', async () => {
    const studio = createPrinter()
    instances.push(studio)
    const template = fixture()
    const snapshot = JSON.stringify(template)
    const result = await studio.toHTML(template, {
      order: { number: 'SO-123' },
    })
    expect(result.html).toContain('SO-123')
    expect(result.warnings).toEqual([])
    expect(JSON.stringify(template)).toBe(snapshot)
  })

  it('isolates custom element rendering and bindings between instances', async () => {
    const text = elementRegistry.get('text')
    if (!text) {
      throw new Error('Text element missing')
    }
    const first = createPrinter({
      elements: [
        {
          ...text,
          resolveBindings() {
            return { props: { content: { format: 'plain', value: 'first' } } }
          },
          toHtml: ({ props }) =>
            String((props.content as { value: string }).value),
          type: 'host',
        },
      ],
    })
    const second = createPrinter({
      elements: [
        {
          ...text,
          toHtml: () => 'second',
          type: 'host',
        },
      ],
    })
    instances.push(first, second)
    const template = fixture()
    template.pages[0].elements[0].type = 'host'
    const results = await Promise.all([
      first.toHTML(template, {}),
      second.toHTML(template, {}),
    ])
    expect(results[0].html).toContain('first')
    expect(results[1].html).toContain('second')
    expect(elementRegistry.get('host')).toBeUndefined()
  })

  it('reports failures through the configured error runtime and rejects', async () => {
    const failure = new Error('renderer failed')
    const capture = vi
      .fn()
      .mockResolvedValue({ duplicate: false, handled: true })
    const studio = createPrinter({
      errors: { addRule: () => () => {}, capture, subscribe: () => () => {} },
      parsers: [
        {
          id: 'html',
          label: 'host',
          parse: async () => {
            throw failure
          },
        },
      ],
    })
    instances.push(studio)
    await expect(studio.toHTML(fixture(), {})).rejects.toBe(failure)
    expect(capture).toHaveBeenCalledWith(failure, { source: 'runtime.html' })
    studio.dispose()
    studio.dispose()
    await expect(studio.toHTML(fixture(), {})).rejects.toThrow('disposed')
  })

  it('passes the configured image timeout to parser options', async () => {
    const parse = vi.fn(async (_document, options) => {
      expect(options.imageLoadTimeoutMs).toBe(100)
      return '<p>ok</p>'
    })
    const studio = createPrinter({
      parsers: [{ id: 'html', label: 'Configured', parse }],
      rendering: { imageLoadTimeoutMs: 100 },
    })
    instances.push(studio)
    await studio.toHTML(fixture(), {})
    expect(parse).toHaveBeenCalledOnce()
  })
})

import { afterEach, describe, expect, it } from 'vitest'

import type { PrintDocument } from '../../core/types'

import { createElement, createPage } from '../../core/document-model'
import { documentVariableRegistry } from '../../core/document-variables'
import { elementRegistry } from '../../core/element-registry'
import { registerBuiltinElements } from '../../elements'
import { createBuiltinParserRegistry } from '../registry'
import { createRenderRuntime } from '../render-runtime'

registerBuiltinElements()
const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
})

function documentWith(...types: string[]): PrintDocument {
  const page = createPage()
  page.elements = types.map((type) => createElement(type))
  return { name: 'Main thread test', pages: [page], version: '1.0' }
}

function setup() {
  const runtime = createRenderRuntime({
    elements: elementRegistry,
    parsers: createBuiltinParserRegistry(elementRegistry).registry,
  })
  disposers.push(runtime.dispose)
  return runtime
}

describe('main-thread rendering', () => {
  it('renders bound HTML without mutating the source document', async () => {
    const runtime = setup()
    const document = documentWith('text', 'rect')
    document.pages[0].elements[0].props = {
      autoHeight: false,
      text: '{{ message }}',
    }
    Reflect.deleteProperty(document.pages[0].elements[1], 'props')
    const original = structuredClone(document)
    const result = await runtime.html(document, { message: 'Main thread' })
    expect(result.html).toContain('Main thread')
    expect(result.warnings).toEqual([])
    expect(document).toEqual(original)
  })

  it('prepares PDF on the main thread', async () => {
    const runtime = setup()
    const result = await runtime.pdf(documentWith('rect'), {})
    expect(result.blob.type).toBe('application/pdf')
    const content = await result.blob.text()
    expect(content).toMatch(/^%PDF-/)
  })

  it('resolves registered document variables', async () => {
    disposers.push(
      documentVariableRegistry.register({
        label: () => 'Business',
        name: 'business',
        resolve: () => 'Custom value',
        type: 'string',
      }),
    )
    const runtime = setup()
    const document = documentWith('text')
    document.pages[0].elements[0].props.text = '{{ $document.business }}'
    const result = await runtime.html(document, {})
    expect(result.html).toContain('Custom value')
  })

  it('uses a replacement parser for the initial parser version', async () => {
    const { registry: parsers } = createBuiltinParserRegistry(elementRegistry)
    parsers.unregister('html')
    parsers.register({
      id: 'html',
      label: 'Custom',
      parse: async () => 'Custom HTML',
    })
    const runtime = createRenderRuntime({ parsers })
    disposers.push(runtime.dispose)
    await expect(runtime.html(documentWith('rect'), {})).resolves.toMatchObject(
      { html: 'Custom HTML' },
    )
  })

  it('cancels pending work when disposed', async () => {
    const runtime = setup()
    const pending = runtime.html(documentWith('rect'), {})
    runtime.dispose()
    await expect(pending).rejects.toMatchObject({ code: 'render.cancelled' })
  })
})

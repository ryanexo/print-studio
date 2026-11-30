import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PrintDocument } from '../../core/types'
import type {
  RenderWorkerRequest,
  RenderWorkerResponse,
} from '../worker/worker-protocol'

import { createElement, createPage } from '../../core/document-model'
import { documentVariableRegistry } from '../../core/document-variables'
import { elementRegistry } from '../../core/element-registry'
import { DesignerException } from '../../core/errors'
import { createRuntimeConfig } from '../../core/runtime-config'
import { registerBuiltinElements } from '../../elements'
import { rectElement } from '../../elements/definitions/rect-element'
import { DEFAULT_LOCALE, i18n } from '../../locales/runtime'
import { renderPrintTemplate } from '../index'
import {
  builtinHtmlParser,
  createBuiltinParserRegistry,
  parserRegistry,
} from '../registry'
import { createRenderRuntime } from '../render-runtime'
import { getWorkerCapabilities } from '../worker/worker-capabilities'
import { handleRenderWorkerRequest } from '../worker/worker-handler'
import {
  restoreRenderError,
  serializeRenderError,
} from '../worker/worker-protocol'

registerBuiltinElements()

class TestWorker {
  automatic = true
  onerror: Worker['onerror'] = null
  onmessage: Worker['onmessage'] = null
  onmessageerror: Worker['onmessageerror'] = null
  requests: RenderWorkerRequest[] = []
  terminated = false

  postMessage(request: RenderWorkerRequest): void {
    this.requests.push(structuredClone(request))
    if (this.automatic) {
      void handleRenderWorkerRequest(structuredClone(request)).then(
        (response) => this.respond(response),
      )
    }
  }

  respond(response: RenderWorkerResponse): void {
    this.onmessage?.call(
      this as unknown as Worker,
      { data: response } as MessageEvent<RenderWorkerResponse>,
    )
  }

  terminate(): void {
    this.terminated = true
  }
}

const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  i18n.global.locale.value = DEFAULT_LOCALE
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function documentWith(...types: string[]): PrintDocument {
  const page = createPage()
  page.elements = types.map((type) => createElement(type))
  return { name: 'Worker test', pages: [page], version: '1.0' }
}

function setup(
  enabled = true,
  parsers = createBuiltinParserRegistry(elementRegistry).registry,
) {
  const workers: TestWorker[] = []
  const config = createRuntimeConfig({ rendering: { worker: enabled } })
  const factory = vi.fn(() => {
    const worker = new TestWorker()
    workers.push(worker)
    return worker as unknown as Worker
  })
  const runtime = createRenderRuntime({
    config: () => config.rendering,
    createWorker: factory,
    elements: elementRegistry,
    parsers,
  })
  disposers.push(runtime.dispose)
  return { config, factory, runtime, workers }
}

describe('render execution routing', () => {
  it('sends normalized properties to the worker and matches main-thread output', async () => {
    const { runtime, workers } = setup()
    const document = documentWith('text', 'rect')
    document.pages[0].elements[0].props = {
      autoHeight: false,
      text: '{{ message }}',
    }
    Reflect.deleteProperty(document.pages[0].elements[1], 'props')
    const original = structuredClone(document)
    const input = { message: 'Sparse template' }
    const expected = await renderPrintTemplate(document, input)
    const result = await runtime.html(document, input)
    expect(result.execution.backend).toBe('worker')
    expect(result.html).toBe(expected.html)
    expect(result.html).toContain('Sparse template')
    expect(result.warnings).toEqual([])
    expect(
      workers[0].requests[0].task.document.pages[0].elements[0].props,
    ).toMatchObject({ fontFamily: 'Microsoft YaHei', padding: 0 })
    expect(document).toEqual(original)
  })

  it('retains the main-thread default without creating a worker or cloning', async () => {
    const factory = vi.fn()
    const snapshot = vi.fn(() => {
      throw new Error('Unexpected snapshot')
    })
    const runtime = createRenderRuntime({ createWorker: factory, snapshot })
    disposers.push(runtime.dispose)
    const document = documentWith('text', 'rect')
    const expected = await renderPrintTemplate(document, {})
    const result = await runtime.html(document, {})
    expect(result.html).toBe(expected.html)
    expect(result.warnings).toEqual(expected.warnings)
    expect(result.execution).toMatchObject({
      backend: 'main',
      reason: 'disabled',
    })
    expect(factory).not.toHaveBeenCalled()
    expect(snapshot).not.toHaveBeenCalled()
  })

  it('generates identical bound HTML and warnings in a reusable worker', async () => {
    const { factory, runtime, workers } = setup()
    const document = documentWith('text', 'rect', 'table')
    document.pages[0].elements[2].props.heightMode = 'fixed'
    document.pages[0].elements[0].props.text = '{{ amount }}'
    const expected = await renderPrintTemplate(document, { amount: 17 })
    const result = await runtime.html(document, { amount: 17 })
    expect(result.html).toBe(expected.html)
    expect(result.warnings).toEqual(expected.warnings)
    expect(result.execution.backend).toBe('worker')
    await runtime.html(document, { amount: 18 })
    expect(factory).toHaveBeenCalledOnce()
    expect(workers[0].requests).toHaveLength(2)
    expect(document.pages[0].elements[0].props.text).toBe('{{ amount }}')
  })

  it('supports raw HTML without expanding business bindings', async () => {
    const { runtime } = setup()
    const document = documentWith('text')
    document.pages[0].elements[0].props.text = '{{ amount }}'
    const result = await runtime.html(document)
    expect(result.html).toContain('{{ amount }}')
    expect(result.execution.backend).toBe('worker')
  })

  it('uses original DOM measurement for auto-height text', async () => {
    const document = documentWith('text')
    document.pages[0].elements[0].props.autoHeight = true
    expect(getWorkerCapabilities(document, true)).toEqual({
      expand: false,
      html: false,
    })
    expect(getWorkerCapabilities(document, false).html).toBe(true)
  })

  it('keeps custom layout bounds on the same thread as document expansion', () => {
    const release = elementRegistry.registerScoped(
      {
        ...rectElement,
        getLayoutBounds(node) {
          return { height: 2, width: 5, x: node.x, y: node.y }
        },
      },
      true,
    )
    disposers.push(release)

    const document = documentWith('rect')
    expect(getWorkerCapabilities(document, true).expand).toBe(false)
    expect(getWorkerCapabilities(document, false).html).toBe(true)
  })

  it('checks inherited template elements as well as page elements', () => {
    const document = documentWith('rect')
    const page = createPage()
    const text = createElement('text')
    text.props.autoHeight = true
    page.elements = [text]
    document.templates = [{ id: 'template', name: 'Template', page }]
    expect(getWorkerCapabilities(document, true).expand).toBe(false)
  })

  it('routes unknown worker modules to the original custom element', async () => {
    const definition = {
      ...rectElement,
      toHtml: () => '<span>Custom output</span>',
      type: 'worker-custom',
    }
    elementRegistry.register(definition)
    disposers.push(() => elementRegistry.unregister(definition.type))
    const { factory, runtime } = setup()
    const result = await runtime.html(documentWith(definition.type), {})
    expect(result.html).toContain('Custom output')
    expect(result.execution).toMatchObject({
      backend: 'main',
      reason: 'element-capability',
    })
    expect(factory).not.toHaveBeenCalled()
  })

  it('preserves replaced parsers instead of silently using builtins', async () => {
    parserRegistry.unregister('html')
    parserRegistry.register({
      id: 'html',
      label: 'Custom',
      parse: async () => 'Custom HTML',
    })
    disposers.push(() => {
      parserRegistry.unregister('html')
      parserRegistry.register(builtinHtmlParser)
    })
    const { factory, runtime } = setup(true, parserRegistry)
    const result = await runtime.html(documentWith('rect'), {})
    expect(result.html).toBe('Custom HTML')
    expect(result.execution.reason).toBe('custom-parser')
    expect(factory).not.toHaveBeenCalled()
  })

  it('keeps custom document variables on the main thread', async () => {
    disposers.push(
      documentVariableRegistry.register({
        label: () => 'Business',
        name: 'business',
        resolve: () => 'Custom value',
        type: 'string',
      }),
    )
    const { factory, runtime } = setup()
    const document = documentWith('text')
    document.pages[0].elements[0].props.text = '{{ $document.business }}'
    const result = await runtime.html(document, {})
    expect(result.html).toContain('Custom value')
    expect(factory).not.toHaveBeenCalled()
  })

  it('performs PDF expansion in the worker and draws with the original parser', async () => {
    const { runtime, workers } = setup()
    const result = await runtime.pdf(documentWith('rect'), {})
    expect(result.execution.backend).toBe('hybrid')
    expect(result.blob.type).toBe('application/pdf')
    expect(workers[0].requests[0].task.kind).toBe('prepare')
    const content = await result.blob.text()
    expect(content.startsWith('%PDF')).toBe(true)
  })

  it('classifies barcode and QR output as hybrid without running DOM in the worker', () => {
    for (const type of ['barcode', 'qrcode']) {
      expect(getWorkerCapabilities(documentWith(type), true)).toEqual({
        expand: true,
        html: false,
      })
    }
  })

  it('retains locale-specific warnings across the worker boundary', async () => {
    const { runtime, workers } = setup()
    const document = documentWith('table')
    document.pages[0].elements[0].props.heightMode = 'fixed'
    const expected = await renderPrintTemplate(document, {})
    const result = await runtime.html(document, {})
    expect(result.warnings).toEqual(expected.warnings)
    expect(workers[0].requests[0].locale.name).toBe(DEFAULT_LOCALE)
  })

  it('preserves a non-default locale rather than translating worker warnings to Chinese', async () => {
    i18n.global.setLocaleMessage('worker-test', {
      elements: {
        tableElement: {
          rowsBindingFailed: 'Missing collection: {bindingPath}',
        },
      },
    })
    i18n.global.locale.value = 'worker-test'
    const { runtime } = setup()
    const document = documentWith('table')
    document.pages[0].elements[0].bindings = { rows: 'missing' }
    const result = await runtime.html(document, {})
    expect(
      result.warnings.some((warning) =>
        warning.includes('Missing collection: missing'),
      ),
    ).toBe(true)
  })

  it('preserves pagination for large bound tables', async () => {
    const document = documentWith('table')
    const table = document.pages[0].elements[0]
    table.props.heightMode = 'auto'
    table.bindings = { rows: 'items' }
    const input = {
      items: Array.from({ length: 300 }, (_, index) => {
        return { name: `Row ${index}`, note: 'Value', quantity: index }
      }),
    }
    const { runtime } = setup()
    const expected = await renderPrintTemplate(document, input)
    const result = await runtime.html(document, input)
    expect(result.execution.backend).toBe('main')
    expect(result.execution.reason).toBe('element-capability')
    expect(result.html).toBe(expected.html)
    expect(result.html.match(/<section /g)?.length).toBeGreaterThan(1)
  })

  it('reconstructs domain exceptions without retrying rendering on the main thread', async () => {
    const { runtime, workers } = setup()
    const document = documentWith()
    document.pages = []
    await expect(runtime.html(document, {})).rejects.toBeInstanceOf(
      DesignerException,
    )
    expect(workers[0].requests).toHaveLength(1)
    const error = restoreRenderError(
      serializeRenderError(
        new DesignerException('User message', {
          code: 'test.failure',
          detail: 'Technical detail',
        }),
      ),
    )
    expect(error).toMatchObject({
      code: 'test.failure',
      message: 'Technical detail',
      userMessage: 'User message',
    })
  })
})

describe('render worker lifecycle', () => {
  it('rejects startup failures as domain errors', async () => {
    const runtime = createRenderRuntime({
      config: () =>
        createRuntimeConfig({ rendering: { worker: true } }).rendering,
      createWorker: () => {
        throw new Error('Blocked by CSP')
      },
    })
    disposers.push(runtime.dispose)
    await expect(runtime.html(documentWith('rect'), {})).rejects.toMatchObject({
      code: 'render.worker-start-failed',
    })
  })

  it('does not create a worker for an already aborted task', async () => {
    const { factory, runtime } = setup()
    const controller = new AbortController()
    controller.abort()
    await expect(
      runtime.html(documentWith('rect'), {}, undefined, {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(factory).not.toHaveBeenCalled()
  })

  it('rejects decoding errors and ignores results from a terminated worker', async () => {
    const { runtime, workers } = setup()
    await runtime.html(documentWith('rect'), {})
    const worker = workers[0]
    worker.automatic = false
    const pending = runtime.html(documentWith('rect'), {})
    const rejected = expect(pending).rejects.toMatchObject({
      code: 'render.worker-message-failed',
    })
    await vi.waitFor(() => expect(worker.requests).toHaveLength(2))
    worker.onmessageerror?.call(
      worker as unknown as Worker,
      new MessageEvent('messageerror'),
    )
    await rejected
    expect(worker.terminated).toBe(true)
    const fresh = runtime.html(documentWith('rect'), {})
    worker.respond({
      id: 3,
      ok: true,
      output: { html: 'stale', kind: 'html', warnings: [] },
    })
    const result = await fresh
    expect(result.html).not.toBe('stale')
    expect(workers).toHaveLength(2)
  })

  it('times out, terminates the failed worker and creates a fresh worker on retry', async () => {
    vi.useFakeTimers()
    const { config, runtime, workers } = setup()
    config.rendering.workerTimeoutMs = 20
    const task = runtime.html(documentWith('rect'), {})
    await task
    workers[0].automatic = false
    const pending = runtime.html(documentWith('rect'), {})
    const rejected = expect(pending).rejects.toMatchObject({
      code: 'render.worker-timeout',
    })
    await vi.advanceTimersByTimeAsync(20)
    await rejected
    expect(workers[0].terminated).toBe(true)
    const result = await runtime.html(documentWith('rect'), {})
    expect(result.execution.backend).toBe('worker')
    expect(workers).toHaveLength(2)
  })

  it('terminates cancelled computation and runs queued exports in a fresh worker', async () => {
    const { runtime, workers } = setup()
    const first = await runtime.html(documentWith('rect'), {})
    expect(first.execution.backend).toBe('worker')
    const worker = workers[0]
    worker.automatic = false
    const controller = new AbortController()
    const preview = runtime.html(documentWith('rect'), {}, undefined, {
      signal: controller.signal,
    })
    const rejected = expect(preview).rejects.toMatchObject({
      name: 'AbortError',
    })
    const exported = runtime.html(documentWith('rect'), {})
    await vi.waitFor(() => expect(worker.requests).toHaveLength(2))
    controller.abort()
    await rejected
    expect(worker.terminated).toBe(true)
    const result = await exported
    expect(result.execution.backend).toBe('worker')
  })

  it('drops cancelled queued previews before dispatch', async () => {
    const { runtime, workers } = setup()
    await runtime.html(documentWith('rect'), {})
    const worker = workers[0]
    worker.automatic = false
    const exported = runtime.html(documentWith('rect'), {})
    const controller = new AbortController()
    const preview = runtime.html(documentWith('rect'), {}, undefined, {
      signal: controller.signal,
    })
    const rejected = expect(preview).rejects.toMatchObject({
      name: 'AbortError',
    })
    controller.abort()
    await rejected
    await vi.waitFor(() => expect(worker.requests).toHaveLength(2))
    worker.respond(await handleRenderWorkerRequest(worker.requests[1]))
    await exported
    expect(worker.requests).toHaveLength(2)
  })

  it('rejects pending requests and releases resources on disposal', async () => {
    const { runtime, workers } = setup()
    await runtime.html(documentWith('rect'), {})
    workers[0].automatic = false
    const pending = runtime.html(documentWith('rect'), {})
    const rejected = expect(pending).rejects.toMatchObject({
      code: 'render.cancelled',
    })
    runtime.dispose()
    await rejected
    expect(workers[0].terminated).toBe(true)
  })
})

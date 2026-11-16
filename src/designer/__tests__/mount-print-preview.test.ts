import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import type { DesignerFrameProps } from '@/designer/frame/view'
import type { BrowserOutputOptions } from '@/runtime/browser-output'
import type { DesignStudio } from '@/studio-types'

import { usePrintPreview } from '@/designer/components/dialogs/use-print-preview'
import { getStudioContext } from '@/designer/facade/bindings'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'
import { createDesigner } from '@/studio'

registerBuiltinElements()

const { frames } = vi.hoisted(() => {
  return { frames: [] as DesignerFrameProps[] }
})

vi.mock('@/core/render/frame', () => {
  return {
    async loadFrameHtml(frame: HTMLIFrameElement, html: string) {
      frame.srcdoc = html
    },
  }
})

vi.mock('@/designer/frame/host', () => {
  return {
    createDesignerFrame(container: HTMLElement, props: DesignerFrameProps) {
      frames.push(props)
      const wrapper = mount(
        defineComponent({
          setup() {
            if (!props.preview) {
              throw new Error('Missing preview source')
            }
            const preview = usePrintPreview(props.preview.source, props.preview)
            return () => h('iframe', { ref: preview.frameRef })
          },
        }),
        { attachTo: container },
      )
      return () => wrapper.unmount()
    },
  }
})

const studios: DesignStudio[] = []

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  frames.splice(0)
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function createStudio() {
  const studio = createDesigner({ storage: false })
  studios.push(studio)
  studio.document.create()
  studio.page.active.elements.clear()
  studio.page.active.elements.add({
    props: { content: { format: 'plain', value: '{{ customer.name }}' } },
    type: 'text',
  })
  return studio
}

function getPreview() {
  const preview = frames.at(-1)?.preview
  if (!preview) {
    throw new Error('Missing mounted preview')
  }
  return preview
}

describe('standalone print preview extension contracts', () => {
  it('snapshots document and input before loading the preview view', async () => {
    const studio = createStudio()
    const input = { customer: { name: 'Original input' } }
    studio.document.rename('Original document')
    const options: BrowserOutputOptions = { mode: 'designer' }
    const opening = studio.preview(input, options)
    input.customer.name = 'Changed input'
    studio.document.rename('Changed document')
    studio.page.active.elements.clear()

    const handle = await opening
    expect(handle.element.srcdoc).toContain('Original input')
    expect(handle.element.srcdoc).not.toContain('Changed input')
    expect(getPreview().source.name).toBe('Original document')
    expect(studio.document.data.name).toBe('Changed document')
    expect(studio.page.active.elements.list).toHaveLength(0)
  })

  it('renders bound table rows in designer preview', async () => {
    const studio = createStudio()
    studio.page.active.elements.clear()
    studio.dataSource.upsert({
      key: 'items',
      label: 'Items',
      sampleData: [{ amount: 2, name: 'Sample', quantity: 1 }],
      schema: [
        {
          children: [
            { name: 'name', type: 'string' },
            { name: 'quantity', type: 'number' },
            { name: 'amount', type: 'number' },
          ],
          name: 'item',
          type: 'array',
        },
      ],
    })
    studio.page.active.elements.add({
      bindings: { rows: 'items' },
      props: {
        columns: [
          { bind: 'name', title: '商品' },
          { bind: 'quantity', title: '数量' },
          { bind: 'amount', title: '金额' },
        ],
        rows: [],
      },
      type: 'table',
    })

    const handle = await studio.preview(
      { items: [{ amount: 4, name: 'Real', quantity: 2 }] },
      { mode: 'designer' },
    )

    expect(handle.warnings).toEqual([])
    handle.close()
  })

  it('uses current host command replacements and reports print lifecycle events', async () => {
    const studio = createStudio()
    const ctx = getStudioContext(studio)
    const before = vi.fn()
    const after = vi.fn()
    ctx.events.on('command:before', before)
    ctx.events.on('command:after', after)
    const replacement = vi.fn()
    ctx.commands.register({
      id: 'preview.print',
      run: replacement,
      title: 'Print',
    })
    ctx.store().ui.openDialog('page')
    const dialog = ctx.store().ui.activeDialog
    const plugins = ctx.plugins.list()
    const handle = await studio.preview({}, { mode: 'designer' })
    const target = handle.element.contentWindow
    if (!target) {
      throw new Error('Missing print window')
    }
    getPreview().source.print(target)
    expect(replacement).toHaveBeenCalledWith(ctx, target)
    expect(before).toHaveBeenCalledWith({ args: [target], id: 'preview.print' })
    expect(after).toHaveBeenCalledWith({ args: [target], id: 'preview.print' })

    const updated = vi.fn()
    ctx.commands.register({ id: 'preview.print', run: updated, title: 'Print' })
    getPreview().source.print(target)
    expect(updated).toHaveBeenCalledWith(ctx, target)
    handle.close()
    expect(ctx.store().ui.activeDialog).toBe(dialog)
    expect(ctx.plugins.list()).toEqual(plugins)
    expect(ctx.commands.get('preview.print')?.run).toBe(updated)
  })

  it('preserves parser replacement and removal for initial rendering and refresh', async () => {
    const studio = createStudio()
    const ctx = getStudioContext(studio)
    ctx.parsers.unregister('html')
    ctx.parsers.register({
      id: 'html',
      label: 'Custom',
      parse: async () => '<p>Custom parser</p>',
    })
    const handle = await studio.preview({}, { mode: 'designer' })
    expect(handle.element.srcdoc).toBe('<p>Custom parser</p>')
    ctx.parsers.unregister('html')
    await expect(getPreview().source.render({})).rejects.toThrow()
    ctx.parsers.register({
      id: 'html',
      label: 'Updated',
      parse: async () => '<p>Updated parser</p>',
    })
    await expect(getPreview().source.render({})).resolves.toMatchObject({
      html: '<p>Updated parser</p>',
    })
    handle.close()
    expect(ctx.parsers.get('html')?.label).toBe('Updated')
    ctx.parsers.unregister('html')
    await expect(studio.preview({}, { mode: 'designer' })).rejects.toThrow()
    expect(document.querySelector('.print-studio-preview')).toBeNull()
    expect(ctx.parsers.get('html')).toBeUndefined()
  })

  it('uses the host element registry for subsequent rendering', async () => {
    const studio = createStudio()
    const ctx = getStudioContext(studio)
    const handle = await studio.preview(
      { customer: { name: 'First' } },
      { mode: 'designer' },
    )
    const definition = ctx.elements.get('text')
    if (!definition) {
      throw new Error('Missing text definition')
    }
    ctx.elements.unregister('text')
    ctx.elements.register({
      ...definition,
      toHtml: () => '<p>Replaced element</p>',
    })
    await expect(getPreview().source.render({})).resolves.toMatchObject({
      html: expect.stringContaining('Replaced element'),
    })
    handle.close()
  })

  it('captures frame and component errors after the preview is ready', async () => {
    const studio = createStudio()
    const ctx = getStudioContext(studio)
    const capture = vi.spyOn(ctx.errors, 'capture')
    const handle = await studio.preview({}, { mode: 'designer' })
    const error = new Error('Post-ready component failure')
    const frame = frames.at(-1)
    if (!frame) {
      throw new Error('Missing preview frame')
    }
    frame.onError(error)
    expect(capture).toHaveBeenCalledWith(error, { source: 'preview.mount' })
    handle.close()
  })

  it('closes independent sessions on studio disposal without replacing host services', async () => {
    const studio = createStudio()
    const ctx = getStudioContext(studio)
    const services = [
      ctx.commands,
      ctx.events,
      ctx.errors,
      ctx.elements,
      ctx.parsers,
    ]
    const first = await studio.preview({}, { mode: 'designer' })
    const second = await studio.preview({}, { mode: 'designer' })
    first.close()
    expect(second.element.isConnected).toBe(true)
    expect([
      ctx.commands,
      ctx.events,
      ctx.errors,
      ctx.elements,
      ctx.parsers,
    ]).toEqual(services)
    studio.dispose()
    expect(document.querySelector('.print-studio-preview')).toBeNull()
    second.close()
  })
})

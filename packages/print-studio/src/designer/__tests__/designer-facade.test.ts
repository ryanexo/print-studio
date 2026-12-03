import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { defineComponent, effectScope, h, nextTick, provide } from 'vue'

import type {
  PrintTargetId,
  PrintTargetRequest,
} from '../../runtime/print-target'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { createEditorContext } from '../context/editor-context'
import { EditorContextKey } from '../context/editor-runtime'
import { getDesignerContext } from '../facade/bindings'
import { createDesignerFacade } from '../facade/designer-facade'
import { useDesigner } from '../facade/use-designer'

registerBuiltinElements()

const studios: ReturnType<typeof useDesigner>[] = []

function createStudio(options: Parameters<typeof useDesigner>[0] = {}) {
  const studio = useDesigner(options)
  studios.push(studio)
  return studio
}

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  vi.restoreAllMocks()
})

describe('designer facade', () => {
  it('wraps an existing context without taking ownership', () => {
    const context = createEditorContext()
    const disposeContext = vi.spyOn(context, 'dispose')
    const studio = createDesignerFacade(context)
    studios.push(studio)
    try {
      studio.document.rename('Shared context')
      expect(context.store().document.data.name).toBe('Shared context')
      studio.dispose()
      studio.dispose()
      expect(disposeContext).not.toHaveBeenCalled()
      expect(() => studio.document.data).toThrow('disposed')
      expect(() => context.store()).not.toThrow()
    } finally {
      context.dispose?.()
    }
  })

  it('uses the injected context and only releases its facade on unmount', () => {
    const context = createEditorContext()
    const disposeContext = vi.spyOn(context, 'dispose')
    let studio: ReturnType<typeof useDesigner> | undefined
    const Child = defineComponent({
      setup() {
        studio = useDesigner()
        return () => h('div')
      },
    })
    const Parent = defineComponent({
      setup() {
        provide(EditorContextKey, context)
        return () => h(Child)
      },
    })
    const wrapper = mount(Parent)
    try {
      expect(studio).toBeDefined()
      studio?.document.rename('Injected context')
      expect(context.store().document.data.name).toBe('Injected context')
      wrapper.unmount()
      expect(() => studio?.document.data).toThrow('disposed')
      expect(disposeContext).not.toHaveBeenCalled()
      expect(() => context.store()).not.toThrow()
    } finally {
      if (wrapper.exists()) {
        wrapper.unmount()
      }
      context.dispose?.()
    }
  })

  it('supports the requested object API and id references without leaking state', () => {
    const ps = createStudio()
    const page = ps.page.create({ id: 'default' })
    const element = page.elements.add({ id: 'demo' })
    expect(element.data?.type).toBe('text')
    const snapshot = element.data
    if (snapshot) {
      snapshot.x = 999
    }
    expect(element.data?.x).toBe(0)
    page.elements.remove(element)
    expect(element.data).toBeUndefined()
    ps.history.undo()
    expect(element.data?.id).toBe('demo')
    page.elements.remove({ id: 'demo' })
    ps.page.remove(page)
    expect(page.data).toBeUndefined()
    ps.history.undo()
    expect(page.data?.id).toBe('default')
    ps.page.remove({ id: 'default' })
    expect(ps.page.get('default')).toBeUndefined()
  })

  it('keeps page operations scoped and rejects duplicate identifiers before mutation', () => {
    const ps = createStudio()
    const first = ps.page.create({ id: 'first' })
    const second = ps.page.create({ id: 'second' })
    const element = second.elements.add({ id: 'el', type: 'rect' })
    first.elements.remove(element)
    expect(element.data).toBeDefined()
    expect(() => first.elements.update(element, { x: 5 })).toThrow('not found')
    expect(() => first.elements.add({ id: 'el' })).toThrow('already exists')
    expect(() => ps.page.create({ id: 'first' })).toThrow('already exists')
    expect(second.elements.list).toHaveLength(1)
    const other = createStudio()
    expect(other.page.get('first')).toBeUndefined()
  })

  it('edits template pages without entering template editing and shares applied dimensions', () => {
    const ps = createStudio()
    const template = ps.template.create({ id: 'master', name: 'Master' })
    template.page.elements.add({ type: 'rect' })
    template.update({ facingPages: true })
    template.evenPage?.elements.add({ type: 'text' })
    template.page.update({ height: 180, width: 120 })
    template.evenPage?.update({ height: 180, width: 120 })
    const page = ps.page.create({ id: 'target' })
    ps.template.apply(template, [page])
    expect(page.data?.width).toBe(120)
    expect(template.page.elements.list).toHaveLength(1)
    expect(template.evenPage?.elements.list).toHaveLength(1)
    expect(getDesignerContext(ps).store().template.editingId).toBeNull()
    expect(() => ps.page.create({ id: 'master' })).toThrow('already exists')
    ps.template.remove(template)
    expect(page.data?.templateId).toBeUndefined()
  })

  it('creates configured repeat and follow blocks with one history step per creation', () => {
    const ps = createStudio()
    const page = ps.page.create({ id: 'layout' })
    const source = page.elements.add({ type: 'rect', y: 10 })
    const member = page.elements.add({ type: 'text', y: 50 })
    const repeat = ps.repeatGroup.create({
      collection: 'items',
      elementIds: [source.id],
      gapY: 8,
      id: 'items',
      pageId: page.id,
    })
    expect(repeat?.data?.collection).toBe('items')
    ps.history.undo()
    expect(ps.repeatGroup.get('items')).toBeUndefined()
    ps.history.redo()
    const follow = ps.followBlock.create({
      elementIds: [member.id],
      gap: 4,
      id: 'footer',
      pageId: page.id,
      target: { id: 'items', kind: 'repeatGroup' },
    })
    expect(follow?.data?.gap).toBe(4)
    follow?.update({ gap: 9 })
    expect(follow?.data?.gap).toBe(9)
    ps.repeatGroup.remove({ id: 'items' }, true)
    expect(source.data).toBeUndefined()
    expect(follow?.data).toBeUndefined()
  })

  it('shares actions and events with the context and renders the latest document', async () => {
    const ps = createStudio()
    const listener = vi.fn()
    const off = ps.events.on('*', listener)
    const page = ps.page.create({ id: 'output' })
    const element = page.elements.add({ type: 'text' })
    page.elements.updateProps(element, { text: 'Facade output' })
    await nextTick()
    expect(listener.mock.calls.some(([name]) => name === 'element:added')).toBe(
      true,
    )
    const html = await ps.toHTML()
    expect(html.html).toContain('Facade output')
    expect(JSON.parse(ps.export.json()).pages).toHaveLength(2)
    const output = getDesignerContext(ps).output
    if (!output) {
      throw new Error('Missing browser output')
    }
    const preview = vi.spyOn(output, 'preview').mockResolvedValue({
      close: vi.fn(),
      element: document.createElement('iframe'),
      warnings: [],
    })
    await ps.preview()
    expect(preview.mock.calls[0]?.[0]).toContain('Facade output')
    const print = vi.spyOn(output, 'print').mockResolvedValue([])
    await ps.print()
    expect(print).toHaveBeenCalledOnce()
    off()
  })

  it('dispatches the print command to the plugin with snapshots and restores browser output on uninstall', async () => {
    expectTypeOf<PrintTargetId>().toBeNever()
    const studio = createStudio()
    const context = getDesignerContext(studio)
    const listener = vi.fn()
    const off = studio.events.on('*', listener)
    const print = vi.fn(async ({ document, input }: PrintTargetRequest) => {
      document.name = 'Mutated snapshot'
      input.value = 2
      return { jobId: 'job-1' }
    })
    const templateName = studio.document.data.name
    const input = { value: 1 }
    try {
      await studio.plugins.use({
        manifest: {
          apiVersion: '1.0',
          id: 'test-printer',
          permissions: ['printing'],
          version: '1.0.0',
        },
        setup(ctx) {
          ctx.extensions.contribute({
            apiVersion: '1.0',
            id: 'external',
            point: 'designer.print.targets',
            value: { default: true, id: 'external', print },
          })
        },
      })
      await expect(studio.print(input)).resolves.toEqual({ jobId: 'job-1' })
      expect(print.mock.calls[0]?.[0].options.target).toBe('external')
      expect(studio.document.data.name).toBe(templateName)
      expect(input.value).toBe(1)
      expect(listener.mock.calls.map(([name]) => name)).toEqual(
        expect.arrayContaining(['command:before', 'command:after']),
      )
      if (!context.output) {
        throw new Error('Missing browser output')
      }
      const browserPrint = vi
        .spyOn(context.output, 'print')
        .mockResolvedValue([])
      // @ts-expect-error Studio 未声明任何显式目标；同时验证运行时不会回退到默认目标。
      const unregistered = studio.print(input, { target: 'browser' })
      await expect(unregistered).rejects.toThrow(
        'Print target is not registered: browser',
      )
      expect(browserPrint).not.toHaveBeenCalled()
      await studio.plugins.uninstall('test-printer')
      await expect(studio.print(input)).resolves.toEqual({ warnings: [] })
      expect(browserPrint).toHaveBeenCalledOnce()
      expect(print).toHaveBeenCalledOnce()
    } finally {
      off()
    }
  })

  it('captures failures, respects externally owned contexts, and disposes owned scopes', async () => {
    const context = createEditorContext()
    const capture = vi
      .spyOn(context.errors, 'capture')
      .mockResolvedValue({ duplicate: false, handled: true })
    const ps = createStudio({ context })
    expect(() => ps.document.loadJson('{')).toThrow()
    expect(capture).toHaveBeenCalled()
    expect(new Set(capture.mock.calls.map(([error]) => error)).size).toBe(1)
    ps.dispose()
    expect(() => ps.page.create()).toThrow('disposed')
    expect(() => context.store()).not.toThrow()
    context.dispose?.()
    const scope = effectScope()
    const scoped = scope.run(() => createStudio())
    if (!scoped) {
      throw new Error('Missing scoped studio')
    }
    const ownedContext = getDesignerContext(scoped)
    const disposeOwnedContext = vi.spyOn(ownedContext, 'dispose')
    scope.stop()
    expect(() => scoped.document.data).toThrow('disposed')
    expect(() => ownedContext.store()).toThrow('disposed')
    scoped.dispose()
    expect(disposeOwnedContext).toHaveBeenCalledOnce()
  })
})

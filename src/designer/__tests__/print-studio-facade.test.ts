// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'

import { createEditorContext } from '../context/editor-context'
import { getStudioContext } from '../facade/bindings'
import { usePrintStudio } from '../facade/use-print-studio'

const studios: ReturnType<typeof usePrintStudio>[] = []

function createStudio(options: Parameters<typeof usePrintStudio>[0] = {}) {
  const studio = usePrintStudio(options)
  studios.push(studio)
  return studio
}

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  vi.restoreAllMocks()
})

describe('design studio facade', () => {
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
    expect(getStudioContext(ps).store().template.editingId).toBeNull()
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
    const output = getStudioContext(ps).output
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

  it('captures failures, respects externally owned contexts, and disposes owned scopes', async () => {
    const context = createEditorContext()
    const capture = vi
      .spyOn(context.errors, 'capture')
      .mockResolvedValue({ duplicate: false, handled: true })
    const ps = createStudio({ context })
    expect(() => ps.document.loadJson('{')).toThrow()
    expect(capture).toHaveBeenCalledOnce()
    ps.dispose()
    expect(() => ps.page.create()).toThrow('disposed')
    expect(() => context.store()).not.toThrow()
    context.dispose?.()
    const scope = effectScope()
    const scoped = scope.run(() => createStudio())
    scope.stop()
    expect(() => scoped?.document.data).toThrow('disposed')
  })
})

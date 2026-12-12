import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NO_TEMPLATE_ID } from '../../core/document-model'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import InfoBar from '../components/panels/info-bar.vue'
import LayersPanel from '../components/panels/layers-panel.vue'
import PagesPanel from '../components/panels/pages-panel.vue'
import {
  createEditorContext,
  EditorContextKey,
} from '../context/editor-context'
import { createDesignerFacade } from '../facade/designer-facade'

registerBuiltinElements()

const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  vi.restoreAllMocks()
})

function createContext() {
  const ctx = createEditorContext()
  disposers.push(() => ctx.dispose?.())
  return ctx
}

describe('command coverage', () => {
  it('preserves synchronous facade mutations and observes replacement commands', () => {
    const ctx = createContext()
    const studio = createDesignerFacade(ctx)
    disposers.push(studio.dispose)
    const events = vi.fn()
    disposers.push(ctx.events.on('command:after', events))
    const page = studio.page.create({ name: 'Command page' })
    const element = page.elements.add({ type: 'rect' })
    expect(element.data?.type).toBe('rect')
    expect(events).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'page.create' }),
    )
    expect(events).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'element.add' }),
    )
    const copy = vi.fn()
    ctx.commands.register({ id: 'edit.copy', run: copy, title: 'Copy' })
    studio.selection.set([element])
    studio.edit.copy()
    expect(copy).toHaveBeenCalledOnce()
    const update = vi.fn()
    ctx.commands.register({
      id: 'element.update',
      run: update,
      title: 'Update',
    })
    element.update({ x: 42 })
    expect(update).toHaveBeenCalledWith(ctx, element.id, { x: 42 })
    expect(element.data?.x).not.toBe(42)
  })

  it('routes info bar zoom and layer panel flags through registered commands', async () => {
    const ctx = createContext()
    const node = ctx.store().element.add('rect')
    if (!node) {
      throw new Error('Missing element')
    }
    ctx.store().selection.set([node.id])
    const zoom = vi.fn()
    const lock = vi.fn()
    const visibility = vi.fn()
    ctx.commands.register({ id: 'view.zoomIn', run: zoom, title: 'Zoom' })
    ctx.commands.register({
      id: 'elementGroup.toggleSelectionLock',
      run: lock,
      title: 'Lock',
    })
    ctx.commands.register({
      id: 'element.toggleVisibility',
      run: visibility,
      title: 'Visibility',
    })
    const options = {
      global: { provide: { [EditorContextKey as symbol]: ctx } },
    }
    const info = mount(InfoBar, options)
    const layers = mount(LayersPanel, options)
    disposers.push(
      () => info.unmount(),
      () => layers.unmount(),
    )
    await info.get('button#zoom-in').trigger('click')
    await layers.get('button[title="锁定"]').trigger('click')
    await layers.get('button[title="隐藏"]').trigger('click')
    expect(zoom).toHaveBeenCalledWith(ctx)
    expect(lock).toHaveBeenCalledWith(ctx)
    expect(visibility).toHaveBeenCalledWith(ctx, node.id)
    expect(node.locked).toBe(false)
    expect(node.visible).toBe(true)
  })

  it('allows replacing template creation from the pages panel', async () => {
    const ctx = createContext()
    const create = vi.fn()
    ctx.commands.register({
      id: 'template.create',
      run: create,
      title: 'Template',
    })
    const panel = mount(PagesPanel, {
      global: { provide: { [EditorContextKey as symbol]: ctx } },
    })
    disposers.push(() => panel.unmount())
    await panel.get('button[aria-label="新建模板"]').trigger('click')
    expect(create).toHaveBeenCalledWith(ctx)
  })

  it('publishes failures without publishing successful action events', async () => {
    const ctx = createContext()
    const events = vi.fn()
    disposers.push(ctx.events.on('*', events))
    expect(() => ctx.store().element.add('missing-element')).toThrow()
    expect(events).toHaveBeenCalledWith(
      'action:failed',
      expect.objectContaining({ name: 'element.add' }),
    )
    expect(events).not.toHaveBeenCalledWith(
      'action:element.add',
      expect.anything(),
    )
    const error = new Error('Async command failed')
    ctx.commands.register({
      id: 'test.failure',
      run: async () => {
        throw error
      },
      title: 'Failure',
    })
    await expect(ctx.commands.execute('test.failure')).rejects.toBe(error)
    expect(
      events.mock.calls.filter(([name]) => name === 'command:error'),
    ).toHaveLength(1)
    expect(events).not.toHaveBeenCalledWith(
      'command:after',
      expect.objectContaining({ id: 'test.failure' }),
    )
  })

  it('publishes semantic follow block events and page cascade removals', async () => {
    const ctx = createContext()
    const store = ctx.store()
    const page = store.page.active
    if (!page) {
      throw new Error('Missing page')
    }
    store.template.applyToPages([page.id], NO_TEMPLATE_ID)
    store.element.removeIds(page.elements.map((node) => node.id))
    const source = store.element.add('rect')
    const footer = store.element.add('rect')
    const repeated = store.element.add('rect')
    if (!source || !footer || !repeated) {
      throw new Error('Missing elements')
    }
    const events = vi.fn()
    disposers.push(ctx.events.on('*', events))
    const group = store.repeatGroup.create(page.id, [repeated.id])
    const block = store.followBlock.create(page.id, [footer.id], {
      id: source.id,
      kind: 'element',
    })
    if (!group || !block) {
      throw new Error('Missing blocks')
    }
    store.followBlock.update(block.id, {
      gap: 8,
      name: 'Footer',
      target: block.target,
    })
    expect(events).toHaveBeenCalledWith('follow-block:created', { block })
    expect(events).toHaveBeenCalledWith(
      'follow-block:updated',
      expect.objectContaining({ id: block.id }),
    )
    store.page.add(210, 297)
    events.mockClear()
    store.page.remove(page.id)
    await flushPromises()
    expect(events).toHaveBeenCalledWith('element:removed', {
      ids: [source.id, footer.id, repeated.id],
      nodes: [source, footer, repeated],
    })
    expect(events).toHaveBeenCalledWith('repeat-group:removed', {
      deleteElements: true,
      id: group.id,
    })
    expect(events).toHaveBeenCalledWith('follow-block:removed', {
      id: block.id,
    })
    expect(
      events.mock.calls.filter(([name]) => name === 'page:removed'),
    ).toHaveLength(1)
  })

  it('reports follow blocks pruned by element deletion exactly once', () => {
    const ctx = createContext()
    const store = ctx.store()
    const source = store.element.add('rect')
    const footer = store.element.add('rect')
    if (!source || !footer) {
      throw new Error('Missing elements')
    }
    const block = store.followBlock.create(store.page.activeId, [footer.id], {
      id: source.id,
      kind: 'element',
    })
    if (!block) {
      throw new Error('Missing block')
    }
    const removed = vi.fn()
    disposers.push(ctx.events.on('follow-block:removed', removed))
    store.element.removeIds([source.id])
    expect(removed).toHaveBeenCalledExactlyOnceWith({ id: block.id })
    store.followBlock.remove(block.id)
    expect(removed).toHaveBeenCalledOnce()
  })
})

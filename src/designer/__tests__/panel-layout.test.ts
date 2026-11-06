// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import type { PanelColumn } from '../stores/types'

import PanelDock from '../components/panels/panel-dock.vue'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { useEditorStore } from '../stores/editor-store'

const content = defineComponent({
  setup() {
    return function () {
      return h('input', { 'aria-label': 'Panel input' })
    }
  },
})
let pinia: ReturnType<typeof createPinia>
const disposers: (() => void)[] = []

beforeEach(function () {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(function () {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
  vi.restoreAllMocks()
})

function registerPanels() {
  const store = useEditorStore()
  for (const id of ['one', 'two', 'three']) {
    store.panel.register({
      component: content,
      icon: 'layers',
      id,
      title: function () {
        return id
      },
    })
  }
  return store.panel
}

function getColumn(): PanelColumn {
  const column = useEditorStore().panel.layout.columns[0]
  if (!column) {
    throw new Error('Missing panel column')
  }
  return column
}

function allPanelIds(): string[] {
  return useEditorStore().panel.layout.columns.flatMap(function (column) {
    return column.groups.flatMap(function (group) {
      return group.panelIds
    })
  })
}

function dispatchPointer(
  target: EventTarget,
  type: string,
  clientX = 0,
  clientY = 0,
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    button: 0,
    clientX,
    clientY,
  })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  target.dispatchEvent(event)
}

describe('panel layout', function () {
  it('registers arbitrary panels without duplicating placement and restores overrides', function () {
    const panel = registerPanels()
    expect(getColumn().groups).toHaveLength(3)
    const previous = panel.definitions.one
    const dispose = panel.register({
      ...previous,
      title: function () {
        return 'override'
      },
    })
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
    expect(panel.definitions.one.title()).toBe('override')
    dispose()
    expect(panel.definitions.one).toBe(previous)
  })

  it('merges tabs, reorders them, splits a tab into a group and prunes empty sources', function () {
    const panel = registerPanels()
    const column = getColumn()
    const first = column.groups[0]
    const second = column.groups[1]
    panel.movePanels(
      { columnId: column.id, groupId: second.id, panelId: 'two' },
      { columnId: column.id, groupId: first.id, placement: 'tab' },
    )
    expect(column.groups).toHaveLength(2)
    expect(first.panelIds).toEqual(['one', 'two'])
    expect(first.activeId).toBe('two')
    panel.movePanels(
      { columnId: column.id, groupId: first.id, panelId: 'two' },
      {
        columnId: column.id,
        groupId: first.id,
        panelId: 'one',
        placement: 'tab',
      },
    )
    expect(first.panelIds).toEqual(['two', 'one'])
    panel.movePanels(
      { columnId: column.id, groupId: first.id, panelId: 'two' },
      { columnId: column.id, groupId: first.id, placement: 'bottom' },
    )
    expect(
      column.groups.map(function (group) {
        return group.panelIds
      }),
    ).toEqual([['one'], ['two'], ['three']])
    expect(new Set(allPanelIds()).size).toBe(3)
  })

  it('moves groups into independent columns and moves a whole column back into tabs', function () {
    const panel = registerPanels()
    const first = getColumn()
    panel.movePanels(
      { columnId: first.id, groupId: first.groups[1].id },
      { columnId: first.id, placement: 'left' },
    )
    const left = panel.dockedColumns[0]
    expect(left.groups[0].panelIds).toEqual(['two'])
    panel.toggleColumn(left.id)
    panel.resizeColumn(left.id, 36)
    expect(left.collapsed).toBe(true)
    expect(left.railWidth).toBe(36)
    expect(first.collapsed).toBe(false)
    panel.movePanels(
      { columnId: left.id },
      { columnId: first.id, groupId: first.groups[0].id, placement: 'tab' },
    )
    expect(panel.layout.columns).toHaveLength(1)
    expect(first.groups[0].panelIds).toEqual(['one', 'two'])
  })

  it('floats and redocks whole columns, keeping tabs and sizing intact', function () {
    const panel = registerPanels()
    const column = getColumn()
    panel.resizeColumn(column.id, 360)
    panel.toggleColumn(column.id)
    panel.movePanels(
      { columnId: column.id },
      { placement: 'float', x: 120, y: 90 },
    )
    expect(panel.dockedColumns).toHaveLength(0)
    const floating = panel.floatingColumns[0]
    expect(floating).toMatchObject({
      collapsed: true,
      width: 360,
      x: 120,
      y: 90,
    })
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
    panel.movePanels({ columnId: floating.id }, { placement: 'after' })
    expect(panel.floatingColumns).toHaveLength(0)
    expect(panel.dockedColumns).toHaveLength(1)
    expect(getColumn().collapsed).toBe(true)
  })

  it('preserves active tabs while toggling popouts and resizing groups', function () {
    const panel = registerPanels()
    const column = getColumn()
    const first = column.groups[0]
    const second = column.groups[1]
    panel.movePanels(
      { columnId: column.id, groupId: second.id },
      { columnId: column.id, groupId: first.id, placement: 'tab' },
    )
    panel.activate(first.id, 'one', true)
    expect(panel.openGroupId).toBe(first.id)
    panel.activate(first.id, 'two')
    expect(panel.openGroupId).toBe(first.id)
    panel.activate(first.id, 'two', true)
    expect(panel.openGroupId).toBeNull()
    panel.resizeGroups(column.id, first.id, column.groups[1].id, 0.3, 2)
    expect(first.weight).toBeCloseTo(0.6)
    expect(column.groups[1].weight).toBeCloseTo(1.4)
  })

  it('persists layout independently of document history and restores it on startup', function () {
    const panel = registerPanels()
    const column = getColumn()
    const before = JSON.stringify(useEditorStore().document.data)
    panel.toggleColumn(column.id)
    panel.resizeColumn(column.id, 45)
    panel.persist()
    const saved = JSON.stringify(panel.layout)
    expect(JSON.stringify(useEditorStore().document.data)).toBe(before)
    disposePinia(pinia)
    pinia = createPinia()
    setActivePinia(pinia)
    const restored = registerPanels()
    expect(JSON.stringify(restored.layout)).toBe(saved)
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
  })

  it('sanitizes corrupted sizes, duplicate panels and stale active tabs', function () {
    localStorage.setItem(
      'print-studio:panel-layout',
      JSON.stringify({
        columns: [
          {
            groups: [
              {
                activeId: 'missing',
                id: 'duplicate',
                panelIds: ['one', 'one', 9],
                weight: -4,
              },
              { id: 'duplicate', panelIds: ['two'] },
            ],
            id: 'duplicate',
            railWidth: -1,
            width: 999999,
          },
          { groups: [{ panelIds: ['one', 'three'] }] },
          null,
        ],
        version: 1,
      }),
    )
    const panel = registerPanels()
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
    expect(getColumn()).toMatchObject({ railWidth: 36, width: 560 })
    expect(getColumn().groups[0]).toMatchObject({
      activeId: 'one',
      weight: 0.05,
    })
    const objectIds = panel.layout.columns.flatMap(function (column) {
      return [
        column.id,
        ...column.groups.map(function (group) {
          return group.id
        }),
      ]
    })
    expect(new Set(objectIds).size).toBe(objectIds.length)
  })

  it('falls back from invalid storage and treats storage unavailability as optional', function () {
    localStorage.setItem('print-studio:panel-layout', '{broken')
    const panel = registerPanels()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function () {
      throw new Error('Storage disabled')
    })
    expect(function () {
      panel.toggleColumn(getColumn().id)
    }).not.toThrow()
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
  })

  it('ignores invalid and self drops, cancels drags, and resets through actions', function () {
    const panel = registerPanels()
    const column = getColumn()
    const before = JSON.stringify(panel.layout)
    panel.movePanels(
      { columnId: column.id },
      { columnId: column.id, groupId: column.groups[0].id, placement: 'tab' },
    )
    panel.movePanels(
      { columnId: column.id, panelId: 'missing' },
      { placement: 'after' },
    )
    expect(JSON.stringify(panel.layout)).toBe(before)
    panel.beginDrag({ columnId: column.id, x: 1, y: 2 })
    panel.updateDrag(50, 60, { placement: 'after' })
    panel.cancelDrag()
    expect(panel.drag).toBeNull()
    expect(JSON.stringify(panel.layout)).toBe(before)
    panel.resetLayout()
    expect(panel.layout.columns).toHaveLength(1)
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
  })

  it('publishes layout actions through the standard event binding without document history', function () {
    const panel = registerPanels()
    const ctx = getEditorContext()
    const listener = vi.fn()
    disposers.push(bindStoreEvents(ctx.store(), ctx.events))
    disposers.push(ctx.events.on('*', listener))
    panel.toggleColumn(getColumn().id)
    expect(listener).toHaveBeenCalledWith(
      'action:panel.toggleColumn',
      expect.objectContaining({ name: 'panel.toggleColumn' }),
    )
    expect(listener).not.toHaveBeenCalledWith(
      'history:pushed',
      expect.anything(),
    )
    expect(listener).not.toHaveBeenCalledWith(
      'document:changed',
      expect.anything(),
    )
  })

  it('cancels pointer drags and releases window listeners on cancellation and unmount', async function () {
    const panel = registerPanels()
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = vi.fn(function () {
      return document.body
    })
    disposers.push(function () {
      document.elementFromPoint = originalElementFromPoint
    })
    const wrapper = mount(PanelDock, { attachTo: document.body })
    dispatchPointer(
      wrapper.get('[data-dock-tab="one"]').element,
      'pointerdown',
      100,
      100,
    )
    dispatchPointer(window, 'pointermove', 200, 200)
    await nextTick()
    expect(panel.drag?.target?.placement).toBe('float')
    dispatchPointer(window, 'pointercancel')
    expect(panel.drag).toBeNull()
    expect(panel.floatingColumns).toHaveLength(0)
    dispatchPointer(
      wrapper.get('[data-dock-tab="one"]').element,
      'pointerdown',
      100,
      100,
    )
    dispatchPointer(window, 'pointermove', 200, 200)
    wrapper.unmount()
    expect(panel.drag).toBeNull()
    dispatchPointer(window, 'pointerup', 200, 200)
    expect(panel.floatingColumns).toHaveLength(0)
  })

  it('does not swallow the first intentional click after a completed pointer drag', async function () {
    const panel = registerPanels()
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = vi.fn(function () {
      return document.body
    })
    disposers.push(function () {
      document.elementFromPoint = originalElementFromPoint
    })
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(function () {
      wrapper.unmount()
    })
    dispatchPointer(
      wrapper.get('[data-dock-tab="one"]').element,
      'pointerdown',
      100,
      100,
    )
    dispatchPointer(window, 'pointermove', 200, 200)
    dispatchPointer(window, 'pointerup', 200, 200)
    await nextTick()
    expect(panel.floatingColumns).toHaveLength(1)
    const toggle = wrapper.get('.panel-column__toggle')
    dispatchPointer(toggle.element, 'pointerdown')
    await toggle.trigger('click')
    expect(getColumn().collapsed).toBe(true)
  })

  it('opens a collapsed panel, closes on outside click or Escape, and retains tab input state', async function () {
    const panel = registerPanels()
    const column = getColumn()
    panel.movePanels(
      { columnId: column.id, groupId: column.groups[1].id },
      { columnId: column.id, groupId: column.groups[0].id, placement: 'tab' },
    )
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(function () {
      wrapper.unmount()
    })
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('retained')
    await wrapper.get('[data-dock-tab="two"]').trigger('click')
    await wrapper.get('[data-dock-tab="one"]').trigger('click')
    expect((inputs[0].element as HTMLInputElement).value).toBe('retained')
    await wrapper.get('.panel-column__toggle').trigger('click')
    expect(wrapper.find('[data-panel-surface]').exists()).toBe(false)
    await wrapper.get('[data-dock-tab="one"]').trigger('click')
    expect(wrapper.find('.panel-group__surface--popout').exists()).toBe(true)
    await wrapper
      .get('.panel-group__surface--popout [data-dock-tab="two"]')
      .trigger('click')
    expect(panel.openGroupId).toBe(column.groups[0].id)
    wrapper
      .get('.panel-group__surface--popout input')
      .element.dispatchEvent(
        new KeyboardEvent('keydown', {
          bubbles: true,
          code: 'Escape',
          key: 'Escape',
        }),
      )
    await nextTick()
    expect(panel.openGroupId).toBeNull()
    window.dispatchEvent(
      new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape' }),
    )
    await wrapper.get('[data-dock-tab="one"]').trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(panel.openGroupId).toBeNull()
  })
})

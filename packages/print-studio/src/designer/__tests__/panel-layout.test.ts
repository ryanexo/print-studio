import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { parse } from 'vue/compiler-sfc'

import type { PanelColumn } from '../stores/types'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import PanelDock from '../components/panels/panel-dock.vue'
import panelDockSource from '../components/panels/panel-dock.vue?raw'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { useEditorStore } from '../stores/editor-store'
import { PANEL_WIDTH_DEFAULT } from '../stores/types'

registerBuiltinElements()

const content = defineComponent({
  setup() {
    return function () {
      return h('input', { 'aria-label': 'Panel input' })
    }
  },
})
let pinia: ReturnType<typeof createPinia>
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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
  return useEditorStore().panel.layout.columns.flatMap((column) => {
    return column.groups.flatMap((group) => {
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
  Object.defineProperty(event, '_vts', { value: Date.now() + 1 })
  target.dispatchEvent(event)
}

describe('panel layout', () => {
  it('keeps a default collapsed column separate when it registers first', () => {
    const panel = useEditorStore().panel
    panel.register({
      component: content,
      defaultCollapsedColumn: true,
      icon: 'file',
      id: 'rail',
      title: () => 'Rail',
    })
    registerPanels()
    expect(panel.dockedColumns).toMatchObject([
      { collapsed: true, groups: [{ panelIds: ['rail'] }] },
      {
        groups: [
          { panelIds: ['one'] },
          { panelIds: ['two'] },
          { panelIds: ['three'] },
        ],
      },
    ])
  })

  it('defaults a registered tab to its sibling and preserves explicit placement until reset', () => {
    const panel = registerPanels()
    panel.register({
      component: content,
      defaultTabWith: 'one',
      icon: 'file',
      id: 'nested',
      title: () => 'Nested',
    })
    const column = getColumn()
    const group = column.groups[0]
    expect(group.panelIds).toEqual(['one', 'nested'])
    expect(group.activeId).toBe('one')
    panel.movePanels(
      { columnId: column.id, groupId: group.id, panelId: 'nested' },
      { placement: 'float', x: 100, y: 100 },
    )
    panel.register({
      component: content,
      defaultTabWith: 'one',
      icon: 'file',
      id: 'nested',
      title: () => 'Replacement',
    })
    expect(panel.floatingColumns[0].groups[0].panelIds).toEqual(['nested'])
    panel.resetLayout()
    expect(getColumn().groups[0]).toMatchObject({
      activeId: 'one',
      panelIds: ['one', 'nested'],
    })
  })

  it('restores a collapsed panel idempotently without resetting its layout', async () => {
    const panel = registerPanels()
    const column = getColumn()
    panel.toggleColumn(column.id)
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => wrapper.unmount())

    expect(panel.ensureVisible('two')).toBe(true)
    await nextTick()
    expect(panel.openGroupId).toBe(column.groups[1].id)
    expect(
      wrapper
        .find(
          '[data-component="panel-group__surface"][data-panel-popout="true"]',
        )
        .exists(),
    ).toBe(true)
    expect(panel.ensureVisible('two')).toBe(true)
    expect(panel.openGroupId).toBe(column.groups[1].id)
    expect(column.collapsed).toBe(true)
    expect(panel.ensureVisible('missing')).toBe(false)
  })

  it('isolates floating panel contents and preserves focus-based stacking order', async () => {
    const panel = registerPanels()
    const column = getColumn()

    for (const panelId of ['one', 'two']) {
      const group = column.groups.find((entry) => {
        return entry.panelIds.includes(panelId)
      })

      if (!group) {
        throw new Error('Missing panel group')
      }

      panel.movePanels(
        { columnId: column.id, groupId: group.id },
        { placement: 'float', x: 120, y: 90 },
      )
    }

    const { descriptor } = parse(panelDockSource)
    const scopedStyle = descriptor.styles.find((style) => {
      return style.scoped
    })

    if (!scopedStyle) {
      throw new Error('Missing panel dock scoped style')
    }

    const style = document.createElement('style')
    style.textContent = scopedStyle.content
    document.head.append(style)
    disposers.push(() => {
      style.remove()
    })

    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => {
      wrapper.unmount()
    })

    const floatingPanels = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-part="panel-dock__floating"]',
      ),
    )
    expect(floatingPanels).toHaveLength(2)

    for (const floatingPanel of floatingPanels) {
      expect(getComputedStyle(floatingPanel).isolation).toBe('isolate')
    }

    expect(
      floatingPanels[1].querySelector('[data-dock-tab="two"]'),
    ).not.toBeNull()

    const input = floatingPanels[0].querySelector('input')
    if (!input) {
      throw new Error('Missing floating panel input')
    }

    dispatchPointer(input, 'pointerdown')
    await nextTick()

    expect(
      Array.from(
        document.querySelectorAll('[data-part="panel-dock__floating"]'),
      ),
    ).toEqual([floatingPanels[1], floatingPanels[0]])
  })

  it('creates and restores layout without crypto.randomUUID', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: crypto.getRandomValues.bind(crypto),
    })
    const panel = registerPanels()
    const column = getColumn()
    panel.movePanels(
      { columnId: column.id, groupId: column.groups[0].id, panelId: 'one' },
      { placement: 'after' },
    )
    const objectIds = panel.layout.columns.flatMap((entry) => {
      return [
        entry.id,
        ...entry.groups.map((group) => {
          return group.id
        }),
      ]
    })
    expect(
      objectIds.every((id) => {
        return id.length > 0
      }),
    ).toBe(true)
    expect(new Set(objectIds).size).toBe(objectIds.length)
    const saved = JSON.stringify(panel.layout)

    disposePinia(pinia)
    pinia = createPinia()
    setActivePinia(pinia)
    const restored = registerPanels()
    expect(JSON.stringify(restored.layout)).toBe(saved)
    expect(allPanelIds().sort()).toEqual(['one', 'three', 'two'])

    restored.resetLayout()
    expect(restored.layout.columns).toHaveLength(1)
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
  })

  it('registers arbitrary panels without duplicating placement and restores overrides', () => {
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

  it('merges tabs, reorders them, splits a tab into a group and prunes empty sources', () => {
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
      column.groups.map((group) => {
        return group.panelIds
      }),
    ).toEqual([['one'], ['two'], ['three']])
    expect(new Set(allPanelIds()).size).toBe(3)
  })

  it('moves groups into independent columns and moves a whole column back into tabs', () => {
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

  it('floats and redocks whole columns, keeping tabs and sizing intact', () => {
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

  it('preserves active tabs while toggling popouts and resizing groups', () => {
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
    panel.resizeGroups(column.id, {
      [column.groups[1].id]: 240,
      [first.id]: 60,
    })
    expect(first.height).toBe(60)
    expect(column.groups[1].height).toBe(240)
    panel.resizeGroups(column.id, { [first.id]: null })
    expect(first.height).toBeUndefined()
  })

  it('persists layout independently of document history and restores it on startup', () => {
    const panel = registerPanels()
    const column = getColumn()
    const before = JSON.stringify(useEditorStore().document.data)
    panel.toggleColumn(column.id)
    panel.toggleGroup(column.id, column.groups[1].id)
    panel.resizeColumn(column.id, 45)
    panel.resizeGroups(column.id, { [column.groups[1].id]: 60 })
    panel.persist()
    const saved = JSON.stringify(panel.layout)
    expect(JSON.stringify(useEditorStore().document.data)).toBe(before)
    disposePinia(pinia)
    pinia = createPinia()
    setActivePinia(pinia)
    const restored = registerPanels()
    expect(JSON.stringify(restored.layout)).toBe(saved)
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
    expect(getColumn().groups[1].collapsed).toBe(true)
    restored.ensureVisible('two')
    expect(getColumn().groups[1].collapsed).toBeUndefined()
  })

  it('sanitizes corrupted sizes, duplicate panels and stale active tabs', () => {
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
    const objectIds = panel.layout.columns.flatMap((column) => {
      return [
        column.id,
        ...column.groups.map((group) => {
          return group.id
        }),
      ]
    })
    expect(new Set(objectIds).size).toBe(objectIds.length)
  })

  it('falls back from invalid storage and treats storage unavailability as optional', () => {
    localStorage.setItem('print-studio:panel-layout', '{broken')
    const panel = registerPanels()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled')
    })
    expect(() => {
      panel.toggleColumn(getColumn().id)
    }).not.toThrow()
    expect(allPanelIds()).toEqual(['one', 'two', 'three'])
  })

  it('ignores invalid and self drops, cancels drags, and resets through actions', () => {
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

  it('publishes layout actions through the standard event binding without document history', () => {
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

  it('cancels pointer drags and releases window listeners on cancellation and unmount', async () => {
    const panel = registerPanels()
    const listener = vi.fn()
    disposers.push(getEditorContext().events.on('*', listener))
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = vi.fn(() => {
      return document.body
    })
    disposers.push(() => {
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
    expect(getComputedStyle(document.body).cursor).toBe('grabbing')
    dispatchPointer(window, 'pointercancel')
    await nextTick()
    expect(panel.drag).toBeNull()
    expect(getComputedStyle(document.body).cursor).not.toBe('grabbing')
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
    expect(getComputedStyle(document.body).cursor).not.toBe('grabbing')
    dispatchPointer(window, 'pointerup', 200, 200)
    expect(panel.floatingColumns).toHaveLength(0)
    expect(
      listener.mock.calls.filter(([name]) => name === 'drag:start'),
    ).toEqual([
      ['drag:start', { tag: 'panel-drag' }],
      ['drag:start', { tag: 'panel-drag' }],
    ])
    expect(listener.mock.calls.filter(([name]) => name === 'drag:end')).toEqual(
      [
        ['drag:end', { moved: true, tag: 'panel-drag' }],
        ['drag:end', { moved: true, tag: 'panel-drag' }],
      ],
    )
  })

  it.each(['tab', 'group', 'column'] as const)(
    'moves real %s contents during dragging without saving the temporary layout',
    async (source) => {
      const panel = registerPanels()
      panel.persist()
      const saved = localStorage.getItem('print-studio:panel-layout')
      const before = JSON.stringify(panel.layout)
      const wrapper = mount(PanelDock, { attachTo: document.body })
      disposers.push(() => wrapper.unmount())
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 280, 300),
      )
      const originalElementFromPoint = document.elementFromPoint
      document.elementFromPoint = vi.fn(() => document.body)
      disposers.push(() => {
        document.elementFromPoint = originalElementFromPoint
      })
      const selectors = {
        column: '[data-test-part="panel-column__grip"]',
        group: '[data-test-part="panel-group__grip"]',
        tab: '[data-dock-tab="one"]',
      }
      dispatchPointer(
        wrapper.get(selectors[source]).element,
        'pointerdown',
        50,
        20,
      )
      dispatchPointer(window, 'pointermove', 200, 120)
      await nextTick()

      const floating = document.querySelector<HTMLElement>(
        '[data-part="panel-dock__floating"][data-dragging="true"]',
      )
      expect(floating).not.toBeNull()
      expect(
        Boolean(
          floating?.querySelector('[data-test-part="panel-column__bar"]'),
        ),
      ).toBe(source === 'column')
      expect(floating?.querySelectorAll('input')).toHaveLength(
        source === 'column' ? 3 : 1,
      )
      expect(floating?.style.left).toBe('150px')
      expect(floating?.style.top).toBe('100px')
      expect(
        document.querySelector('[data-component="panel-dock__preview"]'),
      ).toBeNull()
      expect(panel.floatingColumns).toHaveLength(1)
      expect(localStorage.getItem('print-studio:panel-layout')).toBe(saved)

      dispatchPointer(window, 'pointermove', 250, 150)
      await nextTick()
      expect(floating?.style.left).toBe('200px')
      expect(floating?.style.top).toBe('130px')
      dispatchPointer(window, 'pointercancel')
      await nextTick()
      expect(JSON.stringify(panel.layout)).toBe(before)
      expect(localStorage.getItem('print-studio:panel-layout')).toBe(saved)
      expect(
        document.querySelector(
          '[data-part="panel-dock__floating"][data-dragging="true"]',
        ),
      ).toBeNull()
    },
  )

  it.each([
    [36, true],
    [112, true],
    [36, false],
  ] as const)(
    'keeps the %spx rail appearance (explicit collapse: %s) while dragging and after floating',
    async (railWidth, collapsed) => {
      vi.stubGlobal('innerWidth', collapsed ? 1400 : 700)
      const panel = registerPanels()
      const column = getColumn()
      if (collapsed) {
        panel.toggleColumn(column.id)
      }
      panel.resizeColumn(column.id, railWidth, true)
      const before = JSON.stringify(panel.layout)
      const wrapper = mount(PanelDock, { attachTo: document.body })
      disposers.push(() => wrapper.unmount())
      const tab = wrapper.get('[data-dock-tab="one"]')
      vi.spyOn(tab.element, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(700, 100, railWidth, 34),
      )
      const originalElementFromPoint = document.elementFromPoint
      document.elementFromPoint = vi.fn(() => document.body)
      disposers.push(() => {
        document.elementFromPoint = originalElementFromPoint
      })
      dispatchPointer(tab.element, 'pointerdown', 720, 115)
      dispatchPointer(window, 'pointermove', 620, 215)
      await nextTick()

      const floating = document.querySelector<HTMLElement>(
        '[data-part="panel-dock__floating"][data-dragging="true"]',
      )
      expect(floating?.getAttribute('data-component')).toBe('panel-column')
      expect(floating?.getAttribute('data-dock-collapsed')).toBe('true')
      expect(floating?.style.width).toBe(`${railWidth}px`)
      expect(floating?.style.top).toBe('200px')
      expect(
        floating?.querySelector('[data-test-part="panel-column__bar"]'),
      ).toBeNull()
      expect(floating?.querySelector('[data-panel-surface]')).toBeNull()
      expect(floating?.querySelectorAll('[data-dock-tab]')).toHaveLength(1)
      expect(
        Boolean(
          floating?.querySelector('[data-test-part="panel-group__label"]'),
        ),
      ).toBe(railWidth >= 76)
      expect(panel.floatingColumns[0].width).toBe(column.width)
      dispatchPointer(window, 'pointercancel')
      await nextTick()
      expect(JSON.stringify(panel.layout)).toBe(before)

      const restoredTab = wrapper.get('[data-dock-tab="one"]')
      vi.spyOn(restoredTab.element, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(700, 100, railWidth, 34),
      )
      dispatchPointer(restoredTab.element, 'pointerdown', 720, 115)
      dispatchPointer(window, 'pointermove', 620, 215)
      await nextTick()
      expect(panel.drag?.target?.placement).toBe('float')
      expect(panel.floatingColumns).toHaveLength(1)
      dispatchPointer(window, 'pointerup', 620, 215)
      await nextTick()
      expect(panel.floatingColumns[0]).toMatchObject({
        collapsed: true,
        height: column.height,
        railWidth,
        width: column.width,
      })
      panel.toggleColumn(panel.floatingColumns[0].id)
      await nextTick()
      expect(panel.floatingColumns[0].height).toBeGreaterThanOrEqual(180)
      expect(
        document.querySelector(
          '[data-part="panel-dock__floating"] [data-panel-surface]',
        ),
      ).not.toBeNull()
    },
  )

  it('drags the expanded surface when starting from a collapsed rail popout', async () => {
    const panel = registerPanels()
    const column = getColumn()
    panel.toggleColumn(column.id)
    panel.activate(column.groups[0].id, 'one', true)
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => wrapper.unmount())
    const surface = wrapper.get('[data-panel-surface]')
    vi.spyOn(surface.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(400, 100, PANEL_WIDTH_DEFAULT, 400),
    )
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = vi.fn(() => document.body)
    disposers.push(() => {
      document.elementFromPoint = originalElementFromPoint
    })
    dispatchPointer(
      surface.get('[data-dock-tab]').element,
      'pointerdown',
      430,
      115,
    )
    dispatchPointer(window, 'pointermove', 330, 215)
    await nextTick()
    const floating = document.querySelector(
      '[data-part="panel-dock__floating"][data-dragging="true"]',
    )
    expect(floating?.classList).not.toContain('panel-column--collapsed')
    expect(floating?.querySelectorAll('input')).toHaveLength(1)
    expect(panel.floatingColumns[0].width).toBe(PANEL_WIDTH_DEFAULT)
    expect(panel.openGroupId).toBeNull()
    dispatchPointer(window, 'pointercancel')
  })

  it('keeps the center of an icon-only rail available for merging panels', async () => {
    const panel = registerPanels()
    const column = getColumn()
    panel.toggleColumn(column.id)
    panel.resizeColumn(column.id, 36, true)
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => wrapper.unmount())
    const targetGroup = wrapper.findAll('[data-dock-group]')[1]
    const targetTab = targetGroup.get('[data-dock-tab]')
    vi.spyOn(
      wrapper.get('[data-dock-column]').element,
      'getBoundingClientRect',
    ).mockReturnValue(new DOMRect(700, 0, 36, 800))
    vi.spyOn(targetGroup.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(700, 60, 36, 42),
    )
    vi.spyOn(targetTab.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(700, 64, 36, 34),
    )
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = vi.fn(() => targetTab.element)
    disposers.push(() => {
      document.elementFromPoint = originalElementFromPoint
    })
    dispatchPointer(
      wrapper.get('[data-dock-tab="one"]').element,
      'pointerdown',
      718,
      30,
    )
    dispatchPointer(window, 'pointermove', 718, 80)
    await nextTick()
    expect(panel.drag?.target).toMatchObject({
      columnId: column.id,
      groupId: targetGroup.attributes('data-dock-group'),
      placement: 'tab',
    })
    const preview = document.querySelector<HTMLElement>(
      '[data-component="panel-dock__preview"]',
    )
    expect(preview?.style.width).toBe('36px')
    expect(preview?.style.height).toBe('4px')
    dispatchPointer(window, 'pointerup', 718, 80)
    await nextTick()
    expect(getColumn().groups[0].panelIds).toEqual(['one', 'two'])
  })

  it.each(['column', 'group', 'tab'] as const)(
    'moves an existing floating panel by its %s without jumping or remounting its contents',
    async (source) => {
      const panel = registerPanels()
      const initial = getColumn()
      panel.movePanels(
        { columnId: initial.id, groupId: initial.groups[0].id },
        { placement: 'float', x: 120, y: 90 },
      )
      const column = panel.floatingColumns[0]
      const wrapper = mount(PanelDock, { attachTo: document.body })
      disposers.push(() => wrapper.unmount())
      const floating = document.querySelector<HTMLElement>(
        '[data-part="panel-dock__floating"]',
      )
      const selectors = {
        column: '[data-test-part="panel-column__grip"]',
        group: '[data-test-part="panel-group__grip"]',
        tab: '[data-dock-tab="one"]',
      }
      const handle = floating?.querySelector(selectors[source])
      const input = floating?.querySelector('input')
      if (!floating || !handle || !input) {
        throw new Error('Missing floating panel')
      }
      input.value = 'retained'
      const origin =
        source === 'column'
          ? floating
          : floating.querySelector('[data-dock-group]')
      if (!origin) {
        throw new Error('Missing drag origin')
      }
      vi.spyOn(origin, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(120, 90, 280, 480),
      )
      const originalElementFromPoint = document.elementFromPoint
      document.elementFromPoint = vi.fn(() => document.body)
      disposers.push(() => {
        document.elementFromPoint = originalElementFromPoint
      })
      dispatchPointer(handle, 'pointerdown', 220, 100)
      dispatchPointer(window, 'pointermove', 270, 150)
      await nextTick()
      expect(floating.style.left).toBe('170px')
      expect(floating.style.top).toBe('140px')
      expect(floating.querySelector('input')).toBe(input)
      expect(input.value).toBe('retained')
      expect(
        document.querySelector('[data-component="panel-dock__preview"]'),
      ).toBeNull()
      dispatchPointer(window, 'pointerup', 270, 150)
      await nextTick()
      expect(panel.floatingColumns[0].id).toBe(column.id)
      expect(floating.querySelector('input')).toBe(input)
      expect(
        JSON.parse(localStorage.getItem('print-studio:panel-layout') ?? '{}'),
      ).toMatchObject({
        columns: expect.arrayContaining([
          expect.objectContaining({ id: column.id, x: 170, y: 140 }),
        ]),
      })
    },
  )

  it.each(['Escape', 'blur'] as const)(
    'restores floating positions and saved layout when cancelled by %s',
    async (reason) => {
      const panel = registerPanels()
      panel.movePanels(
        { columnId: getColumn().id },
        { placement: 'float', x: 120, y: 90 },
      )
      const saved = localStorage.getItem('print-studio:panel-layout')
      const before = JSON.stringify(panel.layout)
      const wrapper = mount(PanelDock, { attachTo: document.body })
      disposers.push(() => wrapper.unmount())
      const handle = document.querySelector(
        '[data-part="panel-dock__floating"] [data-test-part="panel-column__grip"]',
      )
      if (!handle) {
        throw new Error('Missing floating handle')
      }
      const originalElementFromPoint = document.elementFromPoint
      document.elementFromPoint = vi.fn(() => document.body)
      disposers.push(() => {
        document.elementFromPoint = originalElementFromPoint
      })
      dispatchPointer(handle, 'pointerdown', 130, 100)
      dispatchPointer(window, 'pointermove', 230, 200)
      await nextTick()
      expect(panel.drag).not.toBeNull()
      if (reason === 'Escape') {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }),
        )
        window.dispatchEvent(
          new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape' }),
        )
      } else {
        window.dispatchEvent(new Event('blur'))
      }
      await nextTick()
      expect(panel.drag).toBeNull()
      expect(JSON.stringify(panel.layout)).toBe(before)
      expect(localStorage.getItem('print-studio:panel-layout')).toBe(saved)
      dispatchPointer(window, 'pointerup', 230, 200)
      expect(JSON.stringify(panel.layout)).toBe(before)
    },
  )

  it('does not swallow the first intentional click after a completed pointer drag', async () => {
    const panel = registerPanels()
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = vi.fn(() => {
      return document.body
    })
    disposers.push(() => {
      document.elementFromPoint = originalElementFromPoint
    })
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => {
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
    const toggle = wrapper.get('[data-component="panel-column__toggle"]')
    dispatchPointer(toggle.element, 'pointerdown')
    await toggle.trigger('click')
    expect(getColumn().collapsed).toBe(true)
  })

  it('shows solid insertion lines for group edges and tab reordering, but an area for merging', async () => {
    const panel = registerPanels()
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => wrapper.unmount())
    const originalElementFromPoint = document.elementFromPoint
    const targetGroup = wrapper.findAll('[data-dock-group]')[1]
    const targetColumn = wrapper.get('[data-dock-column]')
    const targetTab = targetGroup.get('[data-dock-tab]')
    const targetContent = targetGroup.get('[data-panel-surface] input')
    const groupRect = new DOMRect(700, 200, 280, 300)
    vi.spyOn(targetColumn.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(700, 0, 280, 800),
    )
    vi.spyOn(targetGroup.element, 'getBoundingClientRect').mockReturnValue(
      groupRect,
    )
    vi.spyOn(targetTab.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(700, 200, 70, 30),
    )
    document.elementFromPoint = vi.fn(() => targetContent.element)
    disposers.push(() => {
      document.elementFromPoint = originalElementFromPoint
    })
    dispatchPointer(
      wrapper.get('[data-dock-tab="one"]').element,
      'pointerdown',
      800,
      100,
    )

    for (const [clientY, top, placement] of [
      [240, '200px', 'top'],
      [490, '496px', 'bottom'],
    ] as const) {
      dispatchPointer(window, 'pointermove', 800, clientY)
      await nextTick()
      const preview = document.querySelector<HTMLElement>(
        '[data-component="panel-dock__preview"]',
      )
      expect(panel.drag?.target?.placement).toBe(placement)
      expect(preview?.getAttribute('data-component')).toBe(
        'panel-dock__preview',
      )
      expect(preview?.getAttribute('data-insertion')).toBe('true')
      expect(preview?.style.height).toBe('4px')
      expect(preview?.style.top).toBe(top)
      expect(preview?.style.width).toBe('280px')
    }

    dispatchPointer(window, 'pointermove', 800, 350)
    await nextTick()
    expect(panel.drag?.target?.placement).toBe('tab')
    expect(
      document.querySelector(
        '[data-component="panel-dock__preview"][data-insertion="true"]',
      ),
    ).toBeNull()

    document.elementFromPoint = vi.fn(() => targetTab.element)
    dispatchPointer(window, 'pointermove', 750, 210)
    await nextTick()
    const preview = document.querySelector<HTMLElement>(
      '[data-component="panel-dock__preview"]',
    )
    expect(preview?.getAttribute('data-component')).toBe('panel-dock__preview')
    expect(preview?.getAttribute('data-insertion')).toBe('true')
    expect(preview?.style.width).toBe('4px')
    expect(preview?.style.height).toBe('30px')
    expect(preview?.style.left).toBe('700px')
    dispatchPointer(window, 'pointercancel')
  })

  it.each(['tab', 'header', 'grip'] as const)(
    'inserts a panel above the first group when dropped on its %s top edge',
    async (target) => {
      const panel = registerPanels()
      const wrapper = mount(PanelDock, { attachTo: document.body })
      disposers.push(() => wrapper.unmount())
      const column = getColumn()
      const targetGroup = wrapper.findAll('[data-dock-group]')[0]
      const selectors = {
        grip: '[data-test-part="panel-group__grip"]',
        header: '[data-test-part="panel-group__header"]',
        tab: '[data-dock-tab]',
      }
      const hit = targetGroup.get(selectors[target]).element
      const originalElementFromPoint = document.elementFromPoint
      document.elementFromPoint = vi.fn(() => hit)
      disposers.push(() => {
        document.elementFromPoint = originalElementFromPoint
      })
      vi.spyOn(
        wrapper.get('[data-dock-column]').element,
        'getBoundingClientRect',
      ).mockReturnValue(new DOMRect(700, 0, 280, 800))
      vi.spyOn(targetGroup.element, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(700, 18, 280, 250),
      )

      dispatchPointer(
        wrapper.get('[data-dock-tab="three"]').element,
        'pointerdown',
        750,
        600,
      )
      dispatchPointer(window, 'pointermove', 750, 22)
      await nextTick()
      expect(panel.drag?.target).toMatchObject({
        columnId: column.id,
        groupId: column.groups[0].id,
        placement: 'top',
      })
      const preview = document.querySelector<HTMLElement>(
        '[data-component="panel-dock__preview"][data-insertion="true"]',
      )
      expect(preview?.style.top).toBe('18px')
      expect(preview?.style.height).toBe('4px')
      expect(preview?.style.width).toBe('280px')

      dispatchPointer(window, 'pointerup', 750, 22)
      await nextTick()
      expect(allPanelIds()).toEqual(['three', 'one', 'two'])
      expect(panel.drag).toBeNull()
      expect(
        document.querySelector('[data-component="panel-dock__preview"]'),
      ).toBeNull()
    },
  )

  it('opens a collapsed panel, closes on outside click or Escape, and retains tab input state', async () => {
    const panel = registerPanels()
    const column = getColumn()
    panel.movePanels(
      { columnId: column.id, groupId: column.groups[1].id },
      { columnId: column.id, groupId: column.groups[0].id, placement: 'tab' },
    )
    const wrapper = mount(PanelDock, { attachTo: document.body })
    disposers.push(() => {
      wrapper.unmount()
    })
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('retained')
    await wrapper.get('[data-dock-tab="two"]').trigger('click')
    await wrapper.get('[data-dock-tab="one"]').trigger('click')
    expect((inputs[0].element as HTMLInputElement).value).toBe('retained')
    await wrapper
      .get('[data-component="panel-column__toggle"]')
      .trigger('click')
    expect(wrapper.find('[data-panel-surface]').exists()).toBe(false)
    await wrapper.get('[data-dock-tab="one"]').trigger('click')
    expect(
      wrapper
        .find(
          '[data-component="panel-group__surface"][data-panel-popout="true"]',
        )
        .exists(),
    ).toBe(true)
    await wrapper
      .get(
        '[data-component="panel-group__surface"][data-panel-popout="true"] [data-dock-tab="two"]',
      )
      .trigger('click')
    expect(panel.openGroupId).toBe(column.groups[0].id)
    wrapper
      .get(
        '[data-component="panel-group__surface"][data-panel-popout="true"] input',
      )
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

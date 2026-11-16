// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, readonly } from 'vue'

import type { DesignerEventMap } from '@/core/events'

import {
  createElement,
  createTemplate,
  NO_TEMPLATE_ID,
} from '@/core/document-model'
import { TypedEventBus } from '@/core/events'
import { registerBuiltinElements } from '@/elements'

import { bindStoreEvents } from '../events/store-event-bindings'
import { useEditorStore } from '../stores/editor-store'
import { PAGE_GAP_MM } from '../stores/types'

let pinia: ReturnType<typeof createPinia>
let disposeEvents: (() => void) | undefined

beforeEach(() => {
  registerBuiltinElements()
  vi.useFakeTimers()
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  const store = useEditorStore()
  store.document.create()
  store.history.reset()
})

it('keeps QR codes square across size updates, drafts and undo', () => {
  const store = useEditorStore()
  const node = store.element.add('qrcode', { height: 10, width: 30 })
  expect(node).toMatchObject({ height: 30, width: 30 })
  if (!node) {
    throw new Error('Missing QR code')
  }
  store.element.update(node.id, { height: 40 })
  expect(node).toMatchObject({ height: 40, width: 40 })
  store.element.update(node.id, { width: 50 })
  expect(node).toMatchObject({ height: 50, width: 50 })
  store.history.undo()
  expect(store.element.get(node.id)).toMatchObject({ height: 40, width: 40 })
  const draft = createElement('qrcode')
  store.element.setDraft(draft, store.page.activeId)
  store.element.updateDraft({ height: 12, width: 18 })
  expect(store.element.draftElement).toMatchObject({ height: 18, width: 18 })
})

afterEach(() => {
  disposeEvents?.()
  disposeEvents = undefined
  disposePinia(pinia)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('composed editor stores', () => {
  it('expires all feedback and lets readers pause both messages and notifications', () => {
    const store = useEditorStore()
    store.ui.toast('Saved', 'success')
    store.ui.toast('Failed', 'error')
    const saved = store.ui.toasts.find((item) => item.text === 'Saved')
    const failed = store.ui.toasts.find((item) => item.text === 'Failed')
    if (!saved || !failed) {
      throw new Error('Missing feedback')
    }

    vi.advanceTimersByTime(4000)
    expect(store.ui.toasts).toContainEqual(saved)
    store.ui.pauseToast(saved.id)
    store.ui.pauseToast(failed.id)
    vi.advanceTimersByTime(10000)
    expect(store.ui.toasts).toContainEqual(saved)
    expect(store.ui.toasts).toContainEqual(failed)

    store.ui.resumeToast(saved.id)
    store.ui.resumeToast(failed.id)
    vi.advanceTimersByTime(5000)
    expect(store.ui.toasts).not.toContainEqual(saved)
    expect(store.ui.toasts).toContainEqual(failed)
    vi.advanceTimersByTime(3000)
    expect(store.ui.toasts).not.toContainEqual(failed)
    store.$dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('automatically removes untouched feedback and cancels timers on manual dismissal', () => {
    const store = useEditorStore()
    store.ui.toast('Failed', 'error')
    store.ui.toast('Saved', 'success')
    store.ui.toast('Information')
    vi.advanceTimersByTime(5000)
    expect(store.ui.toasts.map((item) => item.text)).toEqual(['Failed'])
    vi.advanceTimersByTime(3000)
    expect(store.ui.toasts).toEqual([])

    store.ui.toast('Dismissed', 'error')
    const item = store.ui.toasts[0]
    store.ui.dismissToast(item.id)
    expect(store.ui.toasts).toEqual([])
    store.$dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('renames data sources atomically while preserving order and rejecting conflicts', () => {
    const store = useEditorStore()
    store.document.data.dataSources = []
    const source = { key: 'orders', label: 'Orders', schema: [] }
    const otherSource = { key: 'customer', label: 'Customer', schema: [] }
    store.dataSource.upsert(source)
    store.dataSource.upsert(otherSource)
    const bus = new TypedEventBus<DesignerEventMap>()
    const onEvent = vi.fn()
    bus.on('*', onEvent)
    disposeEvents = bindStoreEvents(store, bus)
    const renamedSource = { ...source, key: 'invoices' }
    store.dataSource.upsert(renamedSource, source.key)
    expect(store.dataSource.list).toEqual([renamedSource, otherSource])
    expect(
      onEvent.mock.calls.filter(([name]) => name === 'history:pushed'),
    ).toHaveLength(1)
    expect(onEvent).toHaveBeenCalledWith('datasource:upserted', {
      source: renamedSource,
    })
    expect(onEvent).toHaveBeenCalledWith(
      'action:dataSource.upsert',
      expect.objectContaining({ args: [renamedSource, source.key] }),
    )
    expect(onEvent).not.toHaveBeenCalledWith(
      'datasource:removed',
      expect.anything(),
    )

    store.history.undo()
    expect(store.dataSource.list).toEqual([source, otherSource])
    store.history.redo()
    expect(store.dataSource.list).toEqual([renamedSource, otherSource])

    onEvent.mockClear()
    expect(() => {
      store.dataSource.upsert(
        { ...renamedSource, key: otherSource.key },
        renamedSource.key,
      )
    }).toThrow()
    expect(store.dataSource.list).toEqual([renamedSource, otherSource])
    expect(() => {
      store.dataSource.upsert(
        { ...renamedSource, key: 'missingTarget' },
        'missing',
      )
    }).toThrow()
    expect(store.dataSource.list).toEqual([renamedSource, otherSource])
    expect(onEvent.mock.calls.map(([name]) => name)).toEqual([
      'action:failed',
      'action:failed',
    ])
    store.history.undo()
    expect(store.dataSource.list).toEqual([source, otherSource])
  })

  it('updates page geometry through the active scope and keeps template names consistent', () => {
    const store = useEditorStore()
    const pageId = store.page.activeId
    store.template.applyToPages([pageId], NO_TEMPLATE_ID)
    store.scope.updatePage(pageId, { width: 120 })
    expect(store.page.active.width).toBe(120)
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    store.template.enterEdit(template.id)
    const evenPage = template.evenPage
    if (!evenPage) {
      throw new Error('Missing even page')
    }
    store.scope.updatePage(evenPage.id, { name: 'Renamed', width: 80 })
    expect(template.name).toBe('Renamed')
    expect(template.page.name).toBe('Renamed')
    expect(evenPage.name).toBe('Renamed')
    expect(evenPage.width).toBe(80)
    store.scope.updatePage(pageId, { width: 999 })
    expect(store.page.active.width).toBe(120)
  })

  it('synchronizes dimensions when a facing template changes parity', () => {
    const store = useEditorStore()
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    store.template.enterEdit(template.id)
    store.template.updatePage(template.page.id, { width: 90 })
    store.template.updatePage(template.evenPage?.id ?? '', { width: 180 })
    store.template.exitEdit()
    const firstId = store.page.activeId
    store.template.applyToPages([firstId], template.id)
    store.page.copy(firstId)
    const secondId = store.page.activeId
    expect(store.page.get(secondId)?.width).toBe(180)
    store.page.remove(firstId)
    expect(store.page.get(secondId)?.width).toBe(90)
    store.history.undo()
    expect(store.page.get(secondId)?.width).toBe(180)
  })

  it('separates facing template pages and preserves document layout preferences', () => {
    const store = useEditorStore()
    store.view.updateSettings({ pageLayoutMode: 'vertical' })
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    store.template.enterEdit(template.id)

    const [evenLayout, oddLayout] = store.view.pageLayouts
    expect(evenLayout).toBeDefined()
    expect(oddLayout).toBeDefined()
    if (!evenLayout || !oddLayout) {
      return
    }

    expect(oddLayout.x - evenLayout.x - evenLayout.page.width).toBe(PAGE_GAP_MM)
    expect(oddLayout.y).toBe(evenLayout.y)
    store.template.update(template.id, { facingPages: false })
    expect(store.view.pageLayouts).toHaveLength(1)
    store.template.exitEdit()
    expect(store.view.settings.pageLayoutMode).toBe('vertical')
    expect(store.view.pageLayouts.map((layout) => layout.page.id)).toEqual(
      store.page.list.map((page) => page.id),
    )
  })

  it('updates facing template content when pages are inserted or removed', () => {
    const store = useEditorStore()
    const firstPage = store.page.active
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    template.page.elements = [
      createElement('text', {
        props: { content: { format: 'plain', value: 'odd' } },
      }),
    ]
    const evenPage = store.template.get(template.id)?.evenPage
    expect(evenPage).toBeDefined()
    if (!evenPage) {
      return
    }
    evenPage.elements = [
      createElement('text', {
        props: { content: { format: 'plain', value: 'even' } },
      }),
    ]
    store.template.applyToPages([firstPage.id], template.id)
    store.page.copy(firstPage.id)
    const secondPage = store.page.active
    const content = computed(() => {
      const page = store.page.get(secondPage.id)
      if (!page) {
        return undefined
      }
      const resolved = store.template.resolveFor(readonly(page))
      return (
        resolved?.page.elements[0]?.props.content as
          undefined | { value: string }
      )?.value
    })
    expect(content.value).toBe('even')
    store.page.remove(firstPage.id)
    expect(content.value).toBe('odd')
    store.history.undo()
    expect(content.value).toBe('even')
    store.page.copy(firstPage.id)
    expect(content.value).toBe('odd')
    store.history.undo()
    expect(content.value).toBe('even')
    store.history.redo()
    expect(content.value).toBe('odd')
  })

  it('isolates guide queries and mutations to the current editing scope', () => {
    const store = useEditorStore()
    const documentPage = store.page.active
    const documentGuide = store.guide.add(documentPage.id, 'vertical', 15)
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    store.template.enterEdit(template.id)
    expect(store.view.pageLayouts.map((layout) => layout.page.id)).toEqual([
      template.evenPage?.id,
      template.page.id,
    ])
    expect(store.view.getLayout(documentPage.id)).toBeUndefined()
    expect(store.guide.hasAny).toBe(false)
    expect(store.guide.getByPage(documentPage.id)).toEqual([])
    expect(store.guide.find(documentGuide?.id ?? '')).toBeNull()
    expect(store.guide.add(documentPage.id, 'horizontal', 20)).toBeNull()
    store.guide.clear(documentPage.id)
    expect(documentPage.guides).toHaveLength(1)
    const templateGuide = store.guide.add(template.page.id, 'horizontal', 25)
    store.selection.selectGuide(templateGuide?.id ?? null)
    expect(store.guide.hasAny).toBe(true)
    const other = store.template.create()
    store.template.enterEdit(other.id)
    expect(store.selection.selectedGuideId).toBeNull()
    expect(store.guide.hasAny).toBe(false)
    store.guide.clear()
    expect(template.page.guides).toHaveLength(1)
    store.template.enterEdit(template.id)
    store.guide.clear()
    expect(template.page.guides).toEqual([])
    expect(documentPage.guides).toHaveLength(1)
    store.history.undo()
    expect(store.template.editingId).toBeNull()
    expect(store.guide.getByPage(documentPage.id)).toHaveLength(1)
    store.template.enterEdit(template.id)
    expect(store.guide.getByPage(template.id)).toHaveLength(1)
  })

  it('edits both template pages independently and retains the hidden side', () => {
    const store = useEditorStore()
    const documentPageId = store.page.activeId
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    store.template.enterEdit(template.id)
    const evenPage = store.template.get(template.id)?.evenPage
    expect(evenPage).toBeDefined()
    if (!evenPage) {
      return
    }
    store.scope.activate(evenPage.id)
    expect(store.scope.active).toBe(evenPage)
    expect(store.page.activeId).toBe(documentPageId)
    const node = createElement('text', {
      props: { content: { format: 'plain', value: 'even' } },
    })
    evenPage.elements.push(node)
    store.selection.all()
    expect(store.selection.ids).toEqual([node.id])
    store.guide.add(evenPage.id, 'vertical', 18)
    store.template.update(template.id, { facingPages: false })
    expect(store.scope.active?.id).toBe(template.page.id)
    expect(store.selection.ids).toEqual([])
    expect(store.view.pageLayouts).toHaveLength(1)
    store.template.update(template.id, { facingPages: true })
    expect(store.view.pageLayouts).toHaveLength(2)
    expect(evenPage.elements).toEqual([node])
    expect(store.guide.getByPage(evenPage.id)[0]?.position).toBe(18)
    store.template.exitEdit()
    expect(store.guide.getByPage(evenPage.id)).toEqual([])
    expect(store.scope.active?.id).toBe(documentPageId)
  })

  it('detaches inherited template content once and restores the reference on undo', () => {
    const store = useEditorStore()
    const base = store.template.create()
    base.page.elements = [
      createElement('text', {
        props: { content: { format: 'plain', value: 'Base' } },
      }),
    ]
    const child = store.template.create()
    store.template.update(child.id, {
      background: '#ffeecc',
      baseTemplateId: base.id,
      evenPages: true,
      oddPages: true,
    })
    const page = store.page.active
    expect(page).not.toBeNull()
    if (!page) {
      return
    }
    store.template.applyToPages([page.id], child.id)
    const originalCount = page.elements.length
    store.template.detach(page.id)
    expect(page.elements).toHaveLength(originalCount + 1)
    expect(
      (page.elements[0].props.content as undefined | { value: string })?.value,
    ).toBe('Base')
    expect(page.elements[0].id).not.toBe(base.page.elements[0].id)
    expect(page.templateId).toBe(NO_TEMPLATE_ID)
    expect(page.background).toBe('#ffeecc')
    store.template.detach(page.id)
    expect(page.elements).toHaveLength(originalCount + 1)
    store.history.undo()
    expect(store.page.active?.templateId).toBe(child.id)
    expect(store.page.active?.elements).toHaveLength(originalCount)
  })

  it('rejects inheritance cycles without mutating template state', () => {
    const store = useEditorStore()
    const base = store.template.create()
    const child = store.template.create()
    store.template.update(child.id, { baseTemplateId: base.id })
    expect(() =>
      store.template.update(base.id, { baseTemplateId: child.id }),
    ).toThrow()
    expect(base.baseTemplateId).toBeUndefined()
    store.template.remove(base.id)
    expect(child.baseTemplateId).toBeUndefined()
  })

  it('keeps semantic queries reactive without hiding public state', () => {
    const store = useEditorStore()
    const pageId = store.page.activeId
    store.template.applyToPages([pageId], NO_TEMPLATE_ID)
    const getLayout = store.view.getLayout
    const getPage = store.page.get
    const width = computed(() => getPage(pageId)?.width)
    const layoutX = computed(() => getLayout(pageId)?.x)
    expect(store.page.list).toBe(store.document.data.pages)
    expect(store.page.getIndex(pageId)).toBe(0)
    expect(store.page.activeIndex).toBe(0)
    expect(store.page.canRemove).toBe(false)
    expect(store.page.has(pageId)).toBe(true)
    expect(store.page.get('missing')).toBeUndefined()
    expect(store.page.getIndex('missing')).toBe(-1)
    expect(getLayout('missing')).toBeUndefined()
    const initialX = layoutX.value
    store.page.add(400, 300)
    store.page.update(store.page.activeId, {
      height: 300,
      templateId: NO_TEMPLATE_ID,
      width: 400,
    })
    expect(store.page.canRemove).toBe(true)
    expect(store.page.activeIndex).toBe(1)
    expect(layoutX.value).not.toBe(initialX)
    store.view.updateSettings({ pageLayoutMode: 'horizontal' })
    expect(layoutX.value).toBe(initialX)
    store.page.update(pageId, { width: 123 })
    expect(width.value).toBe(123)
    store.history.undo()
    expect(width.value).not.toBe(123)
    expect(getLayout(pageId)?.page).toBe(getPage(pageId))
    store.history.redo()
    expect(width.value).toBe(123)
    const saved = JSON.stringify(store.document.data)
    store.document.create()
    expect(getPage(pageId)).toBeUndefined()
    expect(getLayout(pageId)).toBeUndefined()
    store.document.loadJson(saved)
    expect(width.value).toBe(123)
    expect(getLayout(pageId)?.page).toBe(getPage(pageId))
  })

  it('preserves selection, batch ordering, filtering, and group membership semantics', () => {
    const store = useEditorStore()
    const firstPageId = store.page.activeId
    const first = store.element.add('text')
    const second = store.element.add('rect')
    store.page.add(100, 100)
    const secondPageId = store.page.activeId
    const third = store.element.add('text')
    if (!first || !second || !third) {
      throw new Error('Missing test elements')
    }
    const isFirstSelected = computed(() => store.selection.has(first.id))
    store.selection.set([third.id, second.id, first.id])
    expect(store.selection.primary).toBe(store.element.get(first.id))
    expect(store.selection.single).toBeNull()
    expect(store.selection.isEmpty).toBe(false)
    expect(isFirstSelected.value).toBe(true)
    expect(
      store.element.getMany([third.id, 'missing', first.id, third.id]),
    ).toEqual([third, first, third])
    store.element.update(first.id, { locked: true })
    store.element.update(second.id, { visible: false })
    expect(store.selection.hasLocked).toBe(true)
    expect(store.selection.unlockedNodes).toEqual([second, third])
    expect(store.selection.getNodesOnPage(firstPageId)).toEqual([first, second])
    expect(
      store.selection.getNodesOnPage(firstPageId, { visible: true }),
    ).toEqual([first])
    expect(
      store.selection.getNodesOnPage(firstPageId, { locked: false }),
    ).toEqual([second])
    expect(
      store.element.getByPage(firstPageId, { locked: false, visible: true }),
    ).toEqual([])
    expect(store.element.getByPage('missing')).toEqual([])
    expect(store.selection.getNodesOnPage('missing')).toEqual([])
    expect(store.element.get('missing')).toBeUndefined()
    const firstGroup = store.repeatGroup.create(firstPageId, [
      second.id,
      first.id,
    ])
    const secondGroup = store.repeatGroup.create(secondPageId, [third.id])
    if (!firstGroup || !secondGroup) {
      throw new Error('Missing test groups')
    }
    expect(store.repeatGroup.getByPage(firstPageId)).toEqual([firstGroup])
    expect(store.repeatGroup.getMembers(firstGroup.id)).toEqual([first, second])
    expect(store.repeatGroup.getMembers('missing')).toEqual([])
    expect(
      store.repeatGroup.getByElements([
        third.id,
        first.id,
        second.id,
        'missing',
      ]),
    ).toEqual([secondGroup, firstGroup])
    expect(store.repeatGroup.selected).toBe(
      store.repeatGroup.find(secondGroup.id),
    )
    store.selection.set([first.id])
    expect(store.selection.single).toBe(store.element.get(first.id))
    expect(store.repeatGroup.selected).toBeNull()
    store.selection.clear()
    expect(isFirstSelected.value).toBe(false)
    expect(store.selection.primary).toBeNull()
    expect(store.selection.single).toBeNull()
    expect(store.selection.isEmpty).toBe(true)
  })

  it('refreshes guide, data source, and group queries after deletion and history restore', () => {
    const store = useEditorStore()
    const pageId = store.page.activeId
    const node = store.element.add('text')
    const guide = store.guide.add(pageId, 'horizontal', 12)
    if (!node || !guide) {
      throw new Error('Missing test targets')
    }
    const group = store.repeatGroup.create(pageId, [node.id])
    if (!group) {
      throw new Error('Missing test group')
    }
    store.repeatGroup.update(group.id, { collection: 'testSource' })
    const source = { key: 'testSource', label: 'Test source', schema: [] }
    store.dataSource.upsert(source)
    const memberGroup = computed(() => store.repeatGroup.findByElement(node.id))
    expect(store.guide.hasAny).toBe(true)
    expect(store.guide.get(pageId, guide.id)).toBe(
      store.page.get(pageId)?.guides[0],
    )
    expect(store.guide.find(guide.id)?.page).toBe(store.page.get(pageId))
    expect(store.guide.getByPage(pageId)).toEqual([guide])
    expect(store.guide.getByPage('missing')).toEqual([])
    expect(store.guide.find('missing')).toBeNull()
    expect(store.guide.get(pageId, 'missing')).toBeUndefined()
    expect(store.dataSource.has('testSource')).toBe(true)
    expect(store.dataSource.list).toContain(store.dataSource.get('testSource'))
    expect(store.dataSource.get('testSource')).toEqual(source)
    expect(store.dataSource.get('missing')).toBeUndefined()
    expect(memberGroup.value).toBe(store.repeatGroup.find(group.id))
    store.repeatGroup.update(group.id, { elementIds: [] })
    expect(memberGroup.value).toBeUndefined()
    store.history.undo()
    expect(memberGroup.value?.id).toBe(group.id)
    store.element.removeIds([node.id])
    expect(memberGroup.value).toBeUndefined()
    expect(store.repeatGroup.list).toEqual([])
    store.history.undo()
    expect(memberGroup.value?.id).toBe(group.id)
    expect(store.repeatGroup.getMembers(group.id)[0]).toBe(
      store.element.get(node.id),
    )
    store.guide.clear()
    expect(store.guide.hasAny).toBe(false)
    store.history.undo()
    expect(store.guide.get(pageId, guide.id)?.position).toBe(12)
    store.dataSource.remove('testSource')
    expect(store.dataSource.has('testSource')).toBe(false)
    store.history.undo()
    expect(store.dataSource.has('testSource')).toBe(true)
    const saved = JSON.stringify(store.document.data)
    store.document.create()
    expect(memberGroup.value).toBeUndefined()
    expect(store.guide.hasAny).toBe(false)
    expect(store.dataSource.has('testSource')).toBe(false)
    store.document.loadJson(saved)
    expect(memberGroup.value?.id).toBe(group.id)
    expect(store.guide.hasAny).toBe(true)
    expect(store.dataSource.has('testSource')).toBe(true)
  })

  it('does not publish actions or history for semantic reads', async () => {
    const store = useEditorStore()
    const pageId = store.page.activeId
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing test element')
    }
    const group = store.repeatGroup.create(pageId, [node.id])
    if (!group) {
      throw new Error('Missing test group')
    }
    const bus = new TypedEventBus<DesignerEventMap>()
    const onEvent = vi.fn()
    bus.on('*', onEvent)
    disposeEvents = bindStoreEvents(store, bus)
    expect(store.clipboard.isEmpty).toBe(true)
    store.page.get(pageId)
    store.page.has(pageId)
    store.page.getIndex(pageId)
    store.view.getLayout(pageId)
    store.element.find(node.id)
    store.element.get(node.id)
    store.element.getMany([node.id])
    store.element.getByPage(pageId)
    store.selection.has(node.id)
    store.selection.getNodesOnPage(pageId)
    store.guide.find('missing')
    store.guide.get(pageId, 'missing')
    store.guide.getByPage(pageId)
    store.dataSource.get('missing')
    store.dataSource.has('missing')
    store.repeatGroup.find(group.id)
    store.repeatGroup.findByElement(node.id)
    store.repeatGroup.getByElements([node.id])
    store.repeatGroup.getByPage(pageId)
    store.repeatGroup.getMembers(group.id)
    await nextTick()
    expect(onEvent).not.toHaveBeenCalled()
    store.clipboard.copy()
    expect(store.clipboard.isEmpty).toBe(false)
    expect(onEvent).toHaveBeenCalledWith('clipboard:copied', { nodes: [node] })
    expect(onEvent).toHaveBeenCalledWith(
      'action:clipboard.copy',
      expect.objectContaining({ name: 'clipboard.copy' }),
    )
  })

  it('shares one document and one history across domains', () => {
    const store = useEditorStore()
    expect(useEditorStore()).toBe(store)
    expect(store).not.toHaveProperty('addGuide')
    const pageId = store.page.activeId
    const guide = store.guide.add(pageId, 'horizontal', 12)
    expect(guide).not.toBeNull()
    expect(store.page.active.guides).toContainEqual(guide)
    store.history.undo()
    expect(store.page.active.guides).toEqual([])
    store.history.redo()
    expect(store.page.active.guides[0]?.position).toBe(12)
    store.element.add('text')
    store.history.undo()
    expect(store.page.active.elements).toHaveLength(0)
    expect(store.page.active.guides).toHaveLength(1)
  })

  it('commits transient guide moves once at the end', () => {
    const store = useEditorStore()
    const pageId = store.page.activeId
    const guide = store.guide.add(pageId, 'vertical', 1, { transient: true })
    if (!guide) {
      throw new Error('Missing guide')
    }
    store.guide.move(pageId, guide.id, 10, { transient: true })
    store.guide.move(pageId, guide.id, 20, { transient: true })
    expect(store.history.canUndo).toBe(false)
    store.history.commit()
    store.history.undo()
    expect(store.page.active.guides).toEqual([])
    store.history.redo()
    expect(store.page.active.guides[0]?.position).toBe(20)
  })

  it('defaults element updates to committed edits and supports transient changes', () => {
    const store = useEditorStore()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing element')
    }
    const originalX = node.x
    store.element.update(node.id, { x: 40 })
    store.history.undo()
    expect(store.element.find(node.id)?.node.x).toBe(originalX)
    store.history.redo()
    expect(store.element.find(node.id)?.node.x).toBe(40)
    store.element.updateProps(
      node.id,
      { content: { format: 'plain', value: 'Transient' } },
      { transient: true },
    )
    store.history.commit()
    store.history.undo()
    expect(
      (
        store.element.find(node.id)?.node.props.content as
          undefined | { value: string }
      )?.value,
    ).not.toBe('Transient')
  })

  it('invalidates redo after branching and does not merge nudges across undo', () => {
    const store = useEditorStore()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing element')
    }
    store.selection.set([node.id])
    const originalX = node.x
    store.element.nudge(1, 0)
    store.element.nudge(1, 0)
    store.history.undo()
    expect(store.history.canRedo).toBe(true)
    expect(store.element.find(node.id)?.node.x).toBe(originalX)
    store.history.redo()
    store.selection.set([node.id])
    store.element.nudge(1, 0)
    store.history.undo()
    expect(store.element.find(node.id)?.node.x).toBe(originalX + 2)
    store.document.rename('Branched')
    expect(store.history.canRedo).toBe(false)
  })

  it('cleans selection, repeat groups, and draft state across deletion and history restore', () => {
    const store = useEditorStore()
    const first = store.element.add('text')
    const second = store.element.add('rect')
    if (!first || !second) {
      throw new Error('Missing elements')
    }
    store.repeatGroup.create(store.page.activeId, [first.id, second.id])
    store.element.removeIds([first.id])
    expect(store.document.data.repeatGroups?.[0]?.elementIds).toEqual([
      second.id,
    ])
    store.element.removeIds([second.id])
    expect(store.document.data.repeatGroups).toEqual([])
    store.element.setDraft(createElement('text'), store.page.activeId)
    store.selection.setHoverId(second.id)
    store.selection.setEditingId(second.id)
    store.history.undo()
    expect(store.element.find(second.id)).not.toBeNull()
    expect(store.selection.ids).toEqual([])
    expect(store.selection.hoverId).toBeNull()
    expect(store.selection.editingId).toBeNull()
    expect(store.element.draftElement).toBeNull()
    expect(store.element.draftPageId).toBe('')
  })

  it('reuses unchanged selection IDs while ending inline editing and preserving action events', async () => {
    const store = useEditorStore()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }

    const bus = new TypedEventBus<DesignerEventMap>()
    const onSelectionChange = vi.fn()
    const onSelectionAction = vi.fn()
    bus.on('selection:changed', onSelectionChange)
    bus.on('action:selection.set', onSelectionAction)
    disposeEvents = bindStoreEvents(store, bus)
    store.selection.set([node.id])
    await nextTick()
    const originalIds = store.selection.ids
    onSelectionChange.mockClear()
    onSelectionAction.mockClear()

    store.selection.setEditingId(node.id)
    store.selection.set([node.id])
    await nextTick()
    expect(store.selection.ids).toBe(originalIds)
    expect(store.selection.editingId).toBeNull()
    expect(onSelectionChange).not.toHaveBeenCalled()
    expect(onSelectionAction).toHaveBeenCalledTimes(1)

    store.selection.setEditingId(node.id)
    store.selection.set([], true)
    await nextTick()
    expect(store.selection.ids).toBe(originalIds)
    expect(store.selection.editingId).toBeNull()
    expect(onSelectionChange).not.toHaveBeenCalled()
    expect(onSelectionAction).toHaveBeenCalledTimes(2)
  })

  it('maintains mutually exclusive guide and element selection', async () => {
    const store = useEditorStore()
    const guide = store.guide.add(store.page.activeId, 'horizontal', 10)
    const node = store.element.add('text')
    if (!guide || !node) {
      throw new Error('Missing selection targets')
    }
    store.selection.selectGuide(guide.id)
    store.selection.set([node.id])
    expect(store.selection.selectedGuideId).toBeNull()
    store.selection.selectGuide(guide.id)
    expect(store.selection.ids).toEqual([])
    store.guide.remove(store.page.activeId, guide.id)
    await nextTick()
    expect(store.selection.selectedGuideId).toBeNull()
  })

  it('resets history on load while keeping a new document undoable', () => {
    const store = useEditorStore()
    store.element.add('text')
    const saved = JSON.stringify(store.document.data)
    store.document.create()
    expect(store.page.active.elements).toEqual([])
    store.history.undo()
    expect(store.page.active.elements).toHaveLength(1)
    store.document.loadJson(saved)
    expect(store.history.canUndo).toBe(false)
    expect(store.history.canRedo).toBe(false)
    expect(store.page.activeId).toBe(store.document.data.pages[0]?.id)
    expect(() => store.document.loadJson('invalid')).toThrow()
    expect(store.page.active.elements).toHaveLength(1)
  })

  it('derives namespaced, semantic, and nested action events and releases subscriptions', async () => {
    const store = useEditorStore()
    const bus = new TypedEventBus<DesignerEventMap>()
    const onEvent = vi.fn()
    bus.on('*', onEvent)
    disposeEvents = bindStoreEvents(store, bus)
    const first = store.element.add('text')
    if (!first) {
      throw new Error('Missing element')
    }
    store.selection.set([first.id])
    store.clipboard.cut()
    expect(onEvent).toHaveBeenCalledWith('element:removed', {
      ids: [first.id],
      nodes: [first],
    })
    expect(onEvent).toHaveBeenCalledWith('clipboard:copied', { nodes: [first] })
    expect(onEvent).toHaveBeenCalledWith('clipboard:cut', { nodes: [first] })
    store.guide.add(store.page.activeId, 'horizontal', 5)
    expect(onEvent).toHaveBeenCalledWith(
      'action:guide.add',
      expect.objectContaining({ name: 'guide.add' }),
    )
    expect(onEvent).toHaveBeenCalledWith('history:pushed', expect.any(Object))
    store.history.undo()
    expect(onEvent).toHaveBeenCalledWith('history:changed', expect.any(Object))
    await nextTick()
    disposeEvents()
    onEvent.mockClear()
    store.guide.add(store.page.activeId, 'vertical', 10)
    store.selection.set([])
    await nextTick()
    expect(onEvent).not.toHaveBeenCalled()
  })

  it('saves automatically and cancels pending persistence and toast timers on disposal', async () => {
    const store = useEditorStore()
    store.document.rename('Saved')
    await nextTick()
    vi.advanceTimersByTime(600)
    const raw = localStorage.getItem('print-studio:document')
    expect(JSON.parse(raw ?? '{}').name).toBe('Saved')
    store.document.rename('Not saved')
    store.ui.toast('Pending')
    await nextTick()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    store.$dispose()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(4000)
    expect(setItem).not.toHaveBeenCalled()
  })

  it('keeps semantic payloads and before/after ordering across action mappings', () => {
    const store = useEditorStore()
    const bus = new TypedEventBus<DesignerEventMap>()
    const onEvent = vi.fn()
    bus.on('*', onEvent)
    disposeEvents = bindStoreEvents(store, bus)
    const node = store.element.add('rect')
    if (!node) {
      throw new Error('Missing element')
    }
    const semanticIndex = onEvent.mock.calls.findIndex(
      ([name]) => name === 'element:added',
    )
    const genericIndex = onEvent.mock.calls.findIndex(
      ([name]) => name === 'action:element.add',
    )
    expect(semanticIndex).toBeLessThan(genericIndex)

    store.element.update(node.id, { x: 15 }, { transient: true })
    expect(onEvent).toHaveBeenCalledWith('element:updated', {
      node,
      patch: { x: 15 },
      transient: true,
    })
    store.element.duplicate([node.id])
    expect(onEvent).toHaveBeenCalledWith('element:duplicated', {
      sourceIds: [node.id],
      sourceNodes: [node],
    })
    store.element.removeIds([node.id])
    expect(onEvent).toHaveBeenCalledWith('element:removed', {
      ids: [node.id],
      nodes: [node],
    })

    const source = { key: 'items', label: 'Items', schema: [] }
    store.dataSource.upsert(source)
    store.dataSource.remove(source.key)
    expect(onEvent).toHaveBeenCalledWith('datasource:upserted', { source })
    expect(onEvent).toHaveBeenCalledWith('datasource:removed', { key: 'items' })

    store.ui.toast('Default')
    store.ui.openDialog('page', store.page.activeId)
    store.ui.closeDialog()
    store.ui.openContextMenu(12, 24, [])
    store.ui.closeContextMenu()
    expect(onEvent).toHaveBeenCalledWith('toast:shown', {
      kind: 'info',
      text: 'Default',
    })
    expect(onEvent).toHaveBeenCalledWith('dialog:opened', {
      dialog: expect.objectContaining({ name: 'page' }),
    })
    expect(onEvent).toHaveBeenCalledWith('dialog:closed', {})
    expect(onEvent).toHaveBeenCalledWith('context-menu:opened', {
      x: 12,
      y: 24,
    })
    expect(onEvent).toHaveBeenCalledWith('context-menu:closed', {})

    onEvent.mockClear()
    store.guide.add('missing', 'horizontal', 10)
    store.element.commitDraft()
    expect(onEvent).not.toHaveBeenCalledWith('guide:added', expect.anything())
    expect(onEvent).not.toHaveBeenCalledWith('element:added', expect.anything())
  })
})

describe('owned page extension lifecycle', () => {
  it('creates and removes the layout in the same undo step as the switch', () => {
    const store = useEditorStore()
    const source = store.element.add('table')
    if (!source) {
      throw new Error('Missing source')
    }
    const enable = { ...(source.props.overflow as object), enabled: true }
    store.element.updateProps(source.id, { overflow: enable })
    const settings = source.props.overflow as {
      elementId: string
      templateId: string
    }
    const templateId = settings.templateId
    expect(store.template.get(templateId)?.owner?.elementId).toBe(source.id)
    store.history.undo()
    expect(store.template.get(templateId)).toBeUndefined()
    store.history.redo()
    expect(store.template.get(templateId)).toBeDefined()
    store.element.updateProps(source.id, {
      overflow: { ...settings, enabled: false },
    })
    expect(store.template.get(templateId)).toBeUndefined()
    store.history.undo()
    expect(store.template.get(templateId)).toBeDefined()
    store.history.redo()
    store.element.updateProps(source.id, { overflow: enable })
    expect(
      (
        store.element.get(source.id)?.props.overflow as
          undefined | { templateId: string }
      )?.templateId,
    ).not.toBe(templateId)
  })

  it('ignores managed settings through updates and keeps other template tables independent', () => {
    const store = useEditorStore()
    const source = store.element.add('table', { props: { color: '#123456' } })
    if (!source) {
      throw new Error('Missing source')
    }
    store.element.updateProps(source.id, {
      overflow: { ...(source.props.overflow as object), enabled: true },
    })
    const settings = source.props.overflow as {
      elementId: string
      templateId: string
    }
    const target = store.element.get(settings.elementId)
    if (!target) {
      throw new Error('Missing target')
    }
    store.element.update(target.id, { bindings: { rows: 'invalid' } })
    expect(target.bindings).toBeUndefined()
    store.element.updateProps(target.id, {
      color: '#ff0000',
      overflow: { enabled: true },
      pagination: { crossPage: false, rowsPerPage: 1 },
    })
    expect(target.props.color).toBe('#123456')
    expect(target.props.pagination).toMatchObject({
      crossPage: true,
      rowsPerPage: 0,
    })
    expect(target.props.overflow).toMatchObject({
      enabled: false,
      templateId: '',
    })
    const ordinary = store.template.create()
    const independent = store.element.add('table', {}, ordinary.page.id)
    if (!independent) {
      throw new Error('Missing independent table')
    }
    store.element.update(independent.id, { bindings: { rows: 'independent' } })
    expect(independent.bindings?.rows).toBe('independent')
  })

  function fixture() {
    const store = useEditorStore()
    const source = store.element.add('table')
    if (!source) {
      throw new Error('Missing source fixture')
    }
    const template = createTemplate('内部清单')
    const target = createElement('table')
    template.page.elements.push(target)
    template.owner = { elementId: source.id, purpose: 'overflow' }
    template.requiredElements = [{ elementId: target.id, type: target.type }]
    store.template.import(template)
    store.element.updateProps(source.id, {
      overflow: {
        elementId: target.id,
        enabled: true,
        templateId: template.id,
        threshold: 8,
      },
    })
    return { source, store, target, template }
  }

  it('hides internal resources and protects required elements through every mutation entry', () => {
    const { source, store, target, template } = fixture()
    const ordinary = store.template.create()
    expect(store.template.list.some((item) => item.id === ordinary.id)).toBe(
      true,
    )
    expect(store.template.list.some((item) => item.id === template.id)).toBe(
      false,
    )
    expect(() => store.template.remove(template.id)).toThrow('所属元素')
    expect(() =>
      store.template.applyToPages([store.page.activeId], template.id),
    ).toThrow('所属元素')
    expect(() =>
      store.template.update(ordinary.id, { baseTemplateId: template.id }),
    ).toThrow('所属元素')
    store.template.enterEdit(template.id)
    expect(store.scope.active?.id).toBe(template.page.id)
    expect(() => store.element.removeIds([source.id, target.id])).toThrow(
      '必要元素',
    )
    expect(store.element.get(source.id)).toBeDefined()
    expect(() => store.element.toggleFlag(target.id, 'visible')).toThrow(
      '必要元素',
    )
    expect(() => store.element.update(target.id, { type: 'text' })).toThrow(
      '必要元素',
    )
    expect(() =>
      store.element.updateMany([{ id: target.id, patch: { visible: false } }]),
    ).toThrow('必要元素')
    store.element.update(target.id, { x: 30 })
    expect(store.element.get(target.id)?.x).toBe(30)
  })

  it.each(['duplicate', 'paste', 'cut', 'page'] as const)(
    'clones and rebinds internal templates on %s',
    (operation) => {
      const { source, store, target, template } = fixture()
      store.selection.set([source.id])
      if (operation === 'duplicate') {
        store.element.duplicate([source.id])
      } else if (operation === 'paste' || operation === 'cut') {
        if (operation === 'cut') {
          store.clipboard.cut()
        } else {
          store.clipboard.copy()
        }
        store.clipboard.paste()
      } else {
        store.page.copy(store.page.activeId)
      }
      const copies = store.document.data.pages
        .flatMap((page) => page.elements)
        .filter((node) => node.id !== source.id && node.type === source.type)
      const copy = copies[copies.length - 1]
      if (!copy) {
        throw new Error('Missing copy')
      }
      const reference = copy.props.overflow as {
        elementId: string
        templateId: string
      }
      expect(reference.templateId).not.toBe(template.id)
      expect(reference.elementId).not.toBe(target.id)
      const resource = store.template.get(reference.templateId)
      if (!resource) {
        throw new Error('Missing resource')
      }
      expect(resource.owner?.elementId).toBe(copy.id)
      expect(resource.requiredElements?.[0].elementId).toBe(reference.elementId)
      store.element.removeIds([copy.id])
      expect(store.template.get(reference.templateId)).toBeUndefined()
      if (operation !== 'cut') {
        expect(store.template.get(template.id)).toBeDefined()
      }
      store.history.undo()
      expect(store.template.get(reference.templateId)?.owner?.elementId).toBe(
        copy.id,
      )
      store.history.redo()
      expect(store.template.get(reference.templateId)).toBeUndefined()
    },
  )
})

describe('page-local coordinates', () => {
  it('restores page positions through undo, redo and document reload', () => {
    const store = useEditorStore()
    const pageId = store.page.activeId
    const original = store.view.originOf(pageId)
    store.page.move(pageId, { x: 700, y: 900 })
    store.history.undo()
    expect(store.view.originOf(pageId)).toEqual(original)
    store.history.redo()
    expect(store.view.originOf(pageId)).toEqual({ x: 700, y: 900 })
    store.document.loadJson(JSON.stringify(store.document.data))
    expect(store.view.originOf(pageId)).toEqual({ x: 700, y: 900 })
  })

  it.each([
    { x: NaN, y: 1 },
    { x: 1, y: Infinity },
  ])(
    'rejects invalid positions without changing document or history',
    (position) => {
      const store = useEditorStore()
      expect(() => store.page.move(store.page.activeId, position)).toThrow(
        'Page position must contain finite coordinates',
      )
      expect(store.page.active.position).toBeUndefined()
      expect(store.history.canUndo).toBe(false)
    },
  )

  it('moving a page changes its origin only, never element coordinates', () => {
    const store = useEditorStore()
    const node = store.element.add('rect', {
      height: 10,
      width: 20,
      x: 12,
      y: 8,
    })
    if (!node) {
      throw new Error('Missing rect')
    }
    const pageId = store.page.active.id
    const before = store.view.originOf(pageId)
    store.page.move(pageId, { x: 700, y: 900 })
    expect(store.view.originOf(pageId)).toEqual({ x: 700, y: 900 })
    expect(store.view.toLocal(pageId, { x: 712, y: 908 })).toEqual({
      x: 12,
      y: 8,
    })
    expect(store.view.toGlobal(pageId, { x: 12, y: 8 })).toEqual({
      x: 712,
      y: 908,
    })
    expect(store.element.find(node.id)?.node).toMatchObject({ x: 12, y: 8 })
    store.page.move(pageId, null)
    expect(store.view.originOf(pageId)).toEqual(before)
  })
})

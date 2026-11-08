// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import type { DesignerEventMap } from '@/core/events'

import { expandDocument } from '@/core/document-expand'
import { createBlankTemplate, createPage } from '@/core/document-model'
import { TypedEventBus } from '@/core/events'
import { registerBuiltinElements } from '@/elements'

import { bindStoreEvents } from '../events/store-event-bindings'
import { defineEditorStore } from '../stores/editor-store'
import { builtinTutorials, tutorialSteps } from '../tutorials/builtins'

let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  vi.useFakeTimers()
  registerBuiltinElements()
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(() => {
  disposePinia(pinia)
  vi.useRealTimers()
})

function createStore(options: Parameters<typeof defineEditorStore>[0] = {}) {
  return defineEditorStore({
    initialDocument: {
      name: 'Original',
      pages: [createPage()],
      templates: [createBlankTemplate()],
      version: '1.0',
    },
    persistPreferences: false,
    storage: false,
    ...options,
  })()
}

describe('task tutorials', () => {
  it('publishes tutorial actions and generated layout operations through the shared event bus', () => {
    const store = createStore()
    const events = new TypedEventBus<DesignerEventMap>()
    const dispose = bindStoreEvents(store, events)
    const seen: string[] = []
    const stop = events.on('*', (type) => seen.push(String(type)))
    store.tutorial.open()
    store.tutorial.start('delivery')
    for (let step = 1; step < tutorialSteps.length; step += 1) {
      store.tutorial.next()
    }
    expect(seen).toEqual(
      expect.arrayContaining([
        'action:tutorial.start',
        'action:tutorial.next',
        'template:added',
        'template:applied',
        'repeat-group:created',
        'follow-block:created',
        'page:added',
      ]),
    )
    store.tutorial.finish(false)
    stop()
    dispose()
  })

  it.each(builtinTutorials)(
    'creates a complete printable $id template',
    (course) => {
      const store = createStore()
      store.tutorial.open()
      store.tutorial.start(course.id)
      for (let step = 1; step < tutorialSteps.length; step += 1) {
        store.tutorial.next()
      }
      const template = store.document.getDocument()
      expect(store.view.settings.previewWithData).toBe(true)
      expect(template.name).not.toBe('Original')
      expect(template.pages).toHaveLength(2)
      expect(template.pages[0]).toMatchObject({
        height: course.height,
        width: course.width,
      })
      expect(
        template.templates?.find((item) => item.id === 'tutorial-template'),
      ).toMatchObject({
        evenPage: { margins: { left: 12, right: 18 } },
        facingPages: true,
        page: { margins: { left: 18, right: 12 } },
      })
      expect(template.repeatGroups).toHaveLength(1)
      expect(template.followBlocks).toHaveLength(1)
      const result = expandDocument(template, {
        bill: template.dataSources?.[0]?.sampleData,
      })
      expect(result.warnings).toEqual([])
      expect(result.document.pages.length).toBeGreaterThan(2)
      const texts = result.document.pages.flatMap((page) =>
        page.elements.map((node) => String(node.props.text ?? '')),
      )
      expect(texts.some((text) => text.includes('{{'))).toBe(false)
      expect(texts.filter((text) => text.includes('金额合计'))).toHaveLength(1)
      const summaryPage = result.document.pages.find((page) =>
        page.elements.some((node) =>
          String(node.props.text).includes('金额合计'),
        ),
      )
      expect(summaryPage).toBeDefined()
      const summaryIndex = result.document.pages.findIndex(
        (page) => page === summaryPage,
      )
      const lastDetailIndex = result.document.pages.findIndex((page) =>
        page.elements.some((node) =>
          String(node.props.text).endsWith(` ${course.itemCount}`),
        ),
      )
      expect(lastDetailIndex).toBeGreaterThanOrEqual(0)
      expect(summaryIndex).toBeGreaterThanOrEqual(lastDetailIndex)
      expect(summaryIndex - lastDetailIndex).toBeLessThanOrEqual(1)
      for (const page of result.document.pages) {
        for (const node of page.elements) {
          expect(node.x).toBeGreaterThanOrEqual(0)
          expect(node.x + node.width).toBeLessThanOrEqual(page.width + 0.001)
          expect(node.y + node.height).toBeLessThanOrEqual(page.height + 0.001)
        }
      }
      store.tutorial.next()
      expect(store.tutorial.phase).toBe('finish')
      store.tutorial.finish(true)
      expect(store.document.dirty).toBe(true)
      store.history.undo()
      expect(store.document.data.name).toBe('Original')
    },
  )

  it('restores dirty content, redo history, selection, template scope and view on early exit', () => {
    const store = createStore()
    const template = store.template.create()
    store.template.enterEdit(template.id)
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text')
    }
    store.selection.set([node.id])
    store.document.rename('Unsaved')
    store.document.rename('Redo target')
    store.history.undo()
    store.template.enterEdit(template.id)
    store.selection.set([node.id])
    store.view.setZoom(0.8)
    store.view.updateSettings({ previewWithData: true, showMargins: false })
    const before = store.document.getDocument()
    store.tutorial.open()
    store.tutorial.start('delivery')
    store.tutorial.next()
    store.tutorial.next()
    store.tutorial.requestFinish()
    expect(store.tutorial.phase).toBe('finish')
    store.tutorial.finish(false)
    expect(store.document.getDocument()).toEqual(before)
    expect(store.document.dirty).toBe(true)
    expect(store.selection.ids).toEqual([node.id])
    expect(store.template.editingId).toBe(template.id)
    expect(store.view.zoom).toBe(0.8)
    expect(store.view.settings).toMatchObject({
      previewWithData: true,
      showMargins: false,
    })
    expect(store.history.canRedo).toBe(true)
    store.history.redo()
    expect(store.document.data.name).toBe('Redo target')
  })

  it('suspends autosave and host save until a session finishes', async () => {
    const storage = { get: vi.fn(), set: vi.fn() }
    const onSave = vi.fn()
    const store = createStore({ onSave, storage })
    store.document.rename('Unsaved')
    await nextTick()
    store.tutorial.open()
    store.tutorial.start('delivery')
    store.tutorial.next()
    await nextTick()
    vi.advanceTimersByTime(1000)
    expect(storage.set).not.toHaveBeenCalled()
    await store.document.save()
    expect(onSave).not.toHaveBeenCalled()
    store.tutorial.finish(false)
    await nextTick()
    vi.advanceTimersByTime(1000)
    expect(JSON.parse(storage.set.mock.calls[0]?.[0])).toMatchObject({
      name: 'Unsaved',
    })
  })
})

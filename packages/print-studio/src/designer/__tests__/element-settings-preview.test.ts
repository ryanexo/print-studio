import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { createPage } from '../../core/document-model'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { defineEditorStore } from '../stores/editor-store'

registerBuiltinElements()

let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  vi.useFakeTimers()
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(() => {
  disposePinia(pinia)
  vi.useRealTimers()
})

it('isolates persistence and host reads until confirmation, including nested previews', async () => {
  const storage = { get: vi.fn(), set: vi.fn() }
  const onSave = vi.fn()
  const store = defineEditorStore({
    initialDocument: {
      name: 'Original',
      pages: [createPage()],
      version: '1.0',
    },
    onSave,
    persistPreferences: false,
    storage,
  })()

  store.document.beginPreview()
  store.document.rename('Preview')
  await nextTick()
  vi.advanceTimersByTime(1000)
  expect(storage.set).not.toHaveBeenCalled()
  expect(store.document.dirty).toBe(false)
  await store.document.save()
  expect(onSave.mock.calls[0][0].name).toBe('Original')

  store.document.beginPreview()
  store.document.rename('Nested')
  store.document.finishPreview(true)
  expect(store.document.data.name).toBe('Nested')
  expect(store.document.getDocument().name).toBe('Original')
  store.document.resetPreview()
  expect(store.document.data.name).toBe('Original')
  store.document.rename('Confirmed')
  store.document.finishPreview(true)
  await nextTick()
  vi.advanceTimersByTime(1000)
  expect(JSON.parse(storage.set.mock.calls.at(-1)?.[0] ?? '{}').name).toBe(
    'Confirmed',
  )
  expect(store.document.getDocument().name).toBe('Confirmed')
  store.history.undo()
  expect(store.document.data.name).toBe('Original')
})

it('preserves redo history and pending edits when preview is cancelled', () => {
  const store = defineEditorStore({
    initialDocument: {
      name: 'Original',
      pages: [createPage()],
      version: '1.0',
    },
    persistPreferences: false,
    storage: false,
  })()
  store.document.rename('Redo target')
  store.history.undo()
  store.document.beginPreview()
  expect(store.history.canUndo).toBe(false)
  store.document.rename('Discard')
  store.document.finishPreview(false)
  expect(store.document.data.name).toBe('Original')
  expect(store.history.canUndo).toBe(false)
  expect(store.history.canRedo).toBe(true)
  store.history.redo()
  expect(store.document.data.name).toBe('Redo target')
})

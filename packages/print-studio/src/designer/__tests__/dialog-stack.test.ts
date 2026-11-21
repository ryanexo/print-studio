// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import { defineEditorStore } from '../stores/editor-store'

const useStore = defineEditorStore({ persistPreferences: false })
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
})

afterEach(() => disposePinia(pinia))

describe('designer dialog stack', () => {
  it('resolves nested same-name dialogs in LIFO order and ignores stale session IDs', async () => {
    const { page, ui } = useStore()
    ui.dialogs.open('page')
    const parentId = ui.dialogSessionId
    const child = ui.dialogs.push('page', { pageId: page.activeId })
    const childId = ui.dialogSessionId
    const grandchild = ui.dialogs.push('page')
    const grandchildId = ui.dialogSessionId

    expect(ui.dialogSessions('page').map((session) => session.id)).toEqual([
      parentId,
      childId,
      grandchildId,
    ])
    expect(ui.dialogs.cancel(parentId)).toBe(false)
    expect(ui.dialogs.confirm(grandchildId, 'saved')).toBe(true)
    expect(await grandchild).toEqual({ status: 'confirmed', value: 'saved' })
    expect(ui.dialogSessionId).toBe(childId)
    expect(ui.dialogs.cancel(grandchildId)).toBe(false)
    expect(ui.dialogs.cancel(childId)).toBe(true)
    expect(await child).toEqual({ status: 'cancelled' })
    expect(ui.dialogSessionId).toBe(parentId)
  })

  it('opens an independent dialog without resuming the replaced chain', async () => {
    const { ui } = useStore()
    const parent = ui.dialogs.push('repeat-manager')
    const child = ui.dialogs.push('repeat')
    ui.dialogs.open('page')

    const aborted = { reason: 'replaced', status: 'aborted' }
    expect(await parent).toEqual(aborted)
    expect(await child).toEqual(aborted)
    ui.closeDialog()
    expect(ui.dialogStack).toEqual([])
  })

  it('keeps context return separate from closing the template page dialog', async () => {
    const store = useStore()
    const { navigation, ui } = store
    const template = store.template.create()
    ui.dialogs.open('page', { pageId: store.page.activeId })
    const parentId = ui.dialogSessionId
    const context = navigation.enterTemplate(template.id)
    const child = ui.dialogs.push('page', { pageId: template.page.id })
    ui.dialogs.confirm(ui.dialogSessionId)

    expect(await child).toMatchObject({ status: 'confirmed' })
    expect(ui.activeDialog.name).toBeNull()
    expect(store.template.editingId).toBe(template.id)
    navigation.returnFromTemplate()
    expect(await context?.result).toEqual({ status: 'confirmed' })
    expect(store.template.editingId).toBeNull()
    expect(ui.dialogSessionId).toBe(parentId)
  })

  it('settles children left open at context exit without resurfacing them', async () => {
    const store = useStore()
    const { navigation, ui } = store
    const template = store.template.create()
    ui.dialogs.open('page')
    const context = navigation.enterTemplate(template.id)
    const child = ui.dialogs.push('page')
    navigation.returnFromTemplate()

    expect(await child).toEqual({ reason: 'context-ended', status: 'aborted' })
    expect(await context?.result).toEqual({ status: 'confirmed' })
    expect(ui.dialogSessions('page')).toHaveLength(1)
  })

  it('does not restore page settings for a removed page', async () => {
    const store = useStore()
    const page = store.page.add(210, 297, 'Page settings target')
    store.page.setActive(store.page.list[0].id)
    const template = store.template.create()
    const parent = store.ui.dialogs.push('page', { pageId: page.id })
    store.navigation.enterTemplate(template.id)
    store.page.remove(page.id)
    store.navigation.returnFromTemplate()

    expect(await parent).toEqual({
      reason: 'invalid-context',
      status: 'aborted',
    })
    expect(store.ui.activeDialog.name).toBeNull()
  })

  it('aborts an unavailable template context and restores a valid origin', async () => {
    const store = useStore()
    const template = store.template.create()
    store.ui.dialogs.open('page')
    const parentId = store.ui.dialogSessionId
    const context = store.navigation.enterTemplate(template.id)
    store.template.remove(template.id)
    await nextTick()

    expect(await context?.result).toEqual({
      reason: 'invalid-context',
      status: 'aborted',
    })
    expect(store.ui.dialogSessionId).toBe(parentId)
    expect(store.navigation.contexts).toEqual([])
  })

  it('settles pending dialogs and template contexts when replacing the document', async () => {
    const store = useStore()
    const { navigation, ui } = store
    const template = store.template.create()
    const parent = ui.dialogs.push('page')
    const context = navigation.enterTemplate(template.id)
    const child = ui.dialogs.push('page')
    store.document.create()

    const aborted = { reason: 'document-changed', status: 'aborted' }
    expect(await parent).toEqual(aborted)
    expect(await child).toEqual(aborted)
    expect(await context?.result).toEqual(aborted)
    expect(ui.dialogStack).toEqual([])
    expect(navigation.contexts).toEqual([])
  })

  it('cannot restore an old preview into a replacement document', () => {
    const store = useStore()
    const replacement = store.document.getDocument()
    replacement.name = 'Replacement document'
    store.document.beginPreview()
    store.document.rename('Draft name')
    store.document.load(replacement)
    store.document.finishPreview(false)

    expect(store.document.data.name).toBe(replacement.name)
    expect(store.document.getDocument().name).toBe(replacement.name)
  })

  it('settles pending dialogs when the editor store is disposed', async () => {
    const store = useStore()
    const parent = store.ui.dialogs.push('repeat-manager')
    const child = store.ui.dialogs.push('repeat')
    store.$dispose()

    const aborted = { reason: 'disposed', status: 'aborted' }
    expect(await parent).toEqual(aborted)
    expect(await child).toEqual(aborted)
  })
})

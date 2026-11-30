import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { createElement } from '../../core/document-model'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { installBuiltinCommands } from '../commands/builtins'
import FieldTable from '../components/fields/field-table.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import VariableTextField from '../components/variable-text/variable-text-field.vue'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

registerBuiltinElements()

const ctx = getEditorContext()
const disposers: (() => void)[] = []

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  ctx.plugins.trustHostPlugin(tdesignFormsPlugin)
  ctx.plugins.use(tdesignFormsPlugin)
})

afterEach(() => {
  ctx.plugins.disposeAll()
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  vi.restoreAllMocks()
})

describe('editor architecture', () => {
  it('opens template page settings from the document scope without adding pages', async () => {
    const store = ctx.store()
    const template = store.template.create()
    const count = store.page.list.length
    disposers.push(installBuiltinCommands(ctx))
    await ctx.commands.execute('template.pageSetup', template.page.id)
    expect(store.template.editingId).toBe(template.id)
    expect(store.scope.active?.id).toBe(template.page.id)
    expect(store.ui.activeDialog.pageId).toBe(template.page.id)
    store.scope.updatePage(template.page.id, { width: 111 })
    expect(template.page.width).toBe(111)
    expect(store.page.list).toHaveLength(count)
  })

  it('returns from a nested template to the originating editing context', async () => {
    const store = ctx.store()
    const original = store.template.create()
    const target = store.template.create()
    store.template.enterEdit(original.id)
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing test element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
    disposers.push(installBuiltinCommands(ctx))
    const onEvent = vi.fn()
    disposers.push(bindStoreEvents(store, ctx.events))
    disposers.push(ctx.events.on('*', onEvent))

    await ctx.commands.execute('continuation.editLayout', target.id)
    expect(store.template.editingId).toBe(target.id)
    expect(store.ui.activeDialog.name).toBeNull()
    expect(store.selection.ids).toEqual([])

    await ctx.commands.execute('template.exitEdit')
    expect(store.template.editingId).toBe(original.id)
    expect(store.scope.active?.id).toBe(original.page.id)
    expect(store.selection.ids).toEqual([node.id])
    expect(store.ui.activeDialog.name).toBe('element')
    const eventNames = onEvent.mock.calls.map(([name]) => name)
    expect(eventNames.filter((name) => name.startsWith('dialog:'))).toEqual([
      'dialog:closed',
      'dialog:opened',
    ])
    expect(eventNames).toContain('action:ui.leaveDialogContext')
  })

  it('discards invalid destinations and stale element dialogs on return', () => {
    const store = ctx.store()
    const source = store.element.add('text')
    if (!source) {
      throw new Error('Missing element')
    }
    const target = store.template.create()
    store.selection.set([source.id])
    store.ui.openDialog('element')
    store.navigation.enterTemplate('missing-template')
    expect(store.navigation.contexts).toHaveLength(0)
    expect(store.ui.activeDialog.name).toBe('element')
    store.navigation.enterTemplate(target.id)
    store.navigation.enterTemplate(target.id)
    expect(store.navigation.contexts).toHaveLength(1)
    store.element.removeIds([source.id])
    store.navigation.returnFromTemplate()
    expect(store.selection.ids).toEqual([])
    expect(store.ui.activeDialog.name).toBeNull()
    expect(store.ui.dialogSessions('element')).toEqual([])
  })

  it('clears suspended navigation when loading a new document', () => {
    const store = ctx.store()
    const source = store.element.add('text')
    if (!source) {
      throw new Error('Missing element')
    }
    const target = store.template.create()
    store.selection.set([source.id])
    store.ui.openDialog('element')
    store.navigation.enterTemplate(target.id)
    store.document.create()
    expect(store.navigation.contexts).toEqual([])
    expect(store.ui.dialogSessions('element')).toEqual([])
    store.navigation.returnFromTemplate()
    expect(store.template.editingId).toBeNull()
    expect(store.ui.activeDialog.name).toBeNull()
  })

  it('keeps row-targeted commands scoped when multiple elements are selected', async () => {
    const store = ctx.store()
    const first = store.element.add('text')
    const second = store.element.add('text')
    if (!first || !second) {
      throw new Error('Missing test elements')
    }
    store.selection.set([first.id, second.id])
    disposers.push(installBuiltinCommands(ctx))

    await ctx.commands.execute('element.toggleLock', second.id)
    expect(first.locked).toBe(false)
    expect(second.locked).toBe(true)

    await ctx.commands.execute('edit.delete', second.id)
    expect(store.element.find(first.id)).not.toBeNull()
    expect(store.element.find(second.id)).toBeNull()
  })
  it('routes inspector edits through store actions and element events', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    expect(node).not.toBeNull()
    if (!node) {
      return
    }
    const update = vi.spyOn(store.element, 'updateProps')
    const onUpdate = vi.fn()
    disposers.push(bindStoreEvents(store, ctx.events))
    disposers.push(ctx.events.on('element:updated', onUpdate))
    const wrapper = mount(InspectorField, {
      props: { field: { key: 'text', label: 'Text', type: 'string' }, node },
    })
    disposers.push(() => wrapper.unmount())

    await wrapper.find('input').setValue('Updated')

    expect(update).toHaveBeenCalledWith(
      node.id,
      { text: 'Updated' },
      { transient: true },
    )
    expect(node.props.text).toBe('Updated')
    expect(onUpdate).toHaveBeenCalled()
  })

  it('emits table edits without mutating supplied props', async () => {
    const propsObject = {
      columns: [{ align: 'left', title: 'Original', width: 1 }],
      rows: [['Original cell']],
    }
    const wrapper = mount(FieldTable, {
      props: { propsObject, tableMode: 'columns' },
    })
    disposers.push(() => wrapper.unmount())

    const titleField = wrapper.findComponent(VariableTextField)
    titleField.vm.$emit('update:modelValue', 'Changed')
    titleField.vm.$emit('commit')
    await nextTick()

    expect(propsObject.columns[0].title).toBe('Original')
    const emitted = wrapper.emitted('update:propsObject')
    expect(emitted?.[0]?.[0]).toMatchObject({
      columns: [{ title: 'Changed' }],
    })
  })

  it('derives plugin lifecycle events from store actions', () => {
    const onEvent = vi.fn()
    disposers.push(bindStoreEvents(ctx.store(), ctx.events))
    disposers.push(ctx.events.on('*', onEvent))
    const cleanup = vi.fn()

    ctx.plugins.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:lifecycle',
        permissions: ['commands'],
        version: '1.0.0',
      },
      setup: () => cleanup,
    })
    expect(ctx.store().plugin.names).toContain('test:lifecycle')
    expect(onEvent).toHaveBeenCalledWith('plugin:registered', {
      name: 'test:lifecycle',
    })

    ctx.plugins.dispose('test:lifecycle')
    expect(cleanup).toHaveBeenCalledOnce()
    expect(ctx.store().plugin.names).not.toContain('test:lifecycle')
    expect(onEvent).toHaveBeenCalledWith('plugin:disposed', {
      name: 'test:lifecycle',
    })
  })

  it('restores replaced commands and preserves later overrides on disposal', () => {
    const original = { id: 'file.save', run: vi.fn(), title: 'Original' }
    ctx.commands.register(original)
    const dispose = installBuiltinCommands(ctx)
    const override = { id: 'edit.copy', run: vi.fn(), title: 'Override' }
    ctx.commands.register(override)

    dispose()

    expect(ctx.commands.get('file.save')).toBe(original)
    expect(ctx.commands.get('edit.copy')).toBe(override)
    expect(ctx.commands.has('file.open')).toBe(false)
    ctx.commands.unregister(original.id)
    ctx.commands.unregister(override.id)
  })

  it('removes only the scoped registration being disposed', () => {
    const original = { id: 'test.command', run: vi.fn(), title: 'Original' }
    const shared = { id: original.id, run: vi.fn(), title: 'Scoped' }
    ctx.commands.register(original)
    const first = ctx.commands.registerScoped([shared])
    const second = ctx.commands.registerScoped([shared])

    first()
    first()
    expect(ctx.commands.get(original.id)).toBe(shared)
    second()
    second()
    expect(ctx.commands.get(original.id)).toBe(original)

    const scoped = ctx.commands.registerScoped([shared])
    const replacement = { id: original.id, run: vi.fn(), title: 'Replacement' }
    ctx.commands.register(replacement)
    scoped()
    expect(ctx.commands.get(original.id)).toBe(replacement)
    ctx.commands.unregister(original.id)
  })

  it('does not swallow unregistered element contract errors', async () => {
    expect(() => ctx.store().element.add('unregistered')).toThrow(
      'unregistered',
    )
    expect(createElement('text')).toBeDefined()
    await nextTick()
  })
})

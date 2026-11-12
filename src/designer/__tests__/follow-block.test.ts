// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { registerBuiltinElements } from '@/elements'

import { installBuiltinCommands } from '../commands/builtins'
import FollowDialog from '../components/dialogs/follow-dialog.vue'
import FollowManagerDialog from '../components/dialogs/follow-manager-dialog.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import ElementRenderer from '../components/stage/element-renderer.vue'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

const ctx = getEditorContext()
const disposers: (() => void)[] = []
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  ctx.store().document.create()
  disposers.push(installBuiltinCommands(ctx))
  const disposeForms = tdesignFormsPlugin.setup(ctx)
  if (disposeForms) {
    disposers.push(disposeForms)
  }
})

afterEach(() => {
  disposers
    .splice(0)
    .reverse()
    .forEach((dispose) => dispose())
  disposePinia(pinia)
  vi.restoreAllMocks()
})

function createFixture() {
  const store = ctx.store()
  const source = required(
    store.element.add('rect', { name: 'Source', x: 10, y: 10 }),
  )
  const footer = required(
    store.element.add('text', { name: 'Footer', x: 10, y: 50 }),
  )
  const block = required(
    store.followBlock.create(store.page.activeId, [footer.id], {
      id: source.id,
      kind: 'element',
    }),
  )
  return { block, footer, source, store }
}

function required<Value>(value: null | undefined | Value): Value {
  if (value === undefined || value === null) {
    throw new Error('Missing test fixture')
  }
  return value
}

describe('follow block editor', () => {
  it('derives follow actions from the current selection and rejects ambiguous mixed selections', async () => {
    const { block, footer, store } = createFixture()
    const free = required(store.element.add('rect'))
    const edit = required(ctx.commands.get('data.editFollow'))
    const remove = required(ctx.commands.get('data.removeFollow'))
    store.selection.set([footer.id])
    expect(store.followBlock.selected?.id).toBe(block.id)
    expect(edit.enabled?.()).toBe(true)
    store.selection.set([free.id], true)
    expect(store.followBlock.selected).toBeUndefined()
    expect(edit.enabled?.()).toBe(false)
    expect(remove.enabled?.()).toBe(false)
    await ctx.commands.execute('data.editFollow')
    await ctx.commands.execute('data.removeFollow')
    expect(store.ui.activeDialog.name).toBeNull()
    expect(store.followBlock.find(block.id)).toBeDefined()
    store.selection.set([free.id])
    expect(edit.enabled?.()).toBe(false)
    expect(remove.enabled?.()).toBe(false)
    expect(edit.enabled?.(block.id)).toBe(true)
    await ctx.commands.execute('data.editFollow', block.id)
    expect(store.ui.activeDialog.groupId).toBe(block.id)
  })

  it('offers joining instead of editing for a mixed context-menu selection', async () => {
    const { footer, store } = createFixture()
    const free = required(store.element.add('rect'))
    const wrapper = mount(ElementRenderer, {
      props: {
        index: 0,
        node: free,
        page: store.page.active,
        pxPerMm: 4,
      },
    })
    disposers.push(() => wrapper.unmount())
    store.selection.set([footer.id, free.id])
    await wrapper.trigger('contextmenu')
    const items = store.ui.contextMenu.items.filter(
      (item) => item.type === 'item',
    )
    expect(items.map((item) => item.commandId)).not.toContain('data.editFollow')
    expect(items.map((item) => item.commandId)).not.toContain(
      'data.removeFollow',
    )
    expect(
      items.find((item) => item.commandId === 'data.joinFollow')?.disabled,
    ).toBe(false)
    store.selection.set([footer.id])
    await wrapper.trigger('contextmenu')
    expect(store.selection.ids).toEqual([free.id])
    expect(store.ui.contextMenu.items).not.toContainEqual(
      expect.objectContaining({ commandId: 'data.editFollow' }),
    )
  })

  it('joins selected elements only on confirmation and publishes one undoable membership change', async () => {
    const { block, footer, store } = createFixture()
    const free = required(store.element.add('rect', { x: 33, y: 90 }))
    const originalGeometry = { x: free.x, y: free.y }
    store.selection.set([footer.id, free.id])
    disposers.push(bindStoreEvents(store, ctx.events))
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    await ctx.commands.execute('data.joinFollow')
    const wrapper = mount(FollowDialog, {
      global: {
        stubs: {
          BaseDialog: defineComponent({
            setup(_props, { slots }) {
              return () => h('section', [slots.default?.(), slots.footer?.()])
            },
          }),
        },
      },
    })
    disposers.push(() => wrapper.unmount())
    const form = wrapper.getComponent(DesignerForm)
    expect(form.props('modelValue')).toEqual({ group: block.id })
    expect(block.elementIds).toEqual([footer.id])
    // The open dialog keeps the selection it was opened for.
    store.selection.clear()
    const commit = vi.spyOn(store.history, 'commit')
    const confirm = required(
      wrapper.findAll('button').find((button) => button.text() === '确定'),
    )
    await confirm.trigger('click')
    await flushPromises()
    expect(store.followBlock.find(block.id)?.elementIds).toEqual([
      footer.id,
      free.id,
    ])
    expect(store.element.get(free.id)).toMatchObject(originalGeometry)
    expect(commit).toHaveBeenCalledOnce()
    expect(onEvent).toHaveBeenCalledWith(
      'action:followBlock.addMembers',
      expect.objectContaining({ args: [block.id, [footer.id, free.id]] }),
    )
    expect(onEvent).toHaveBeenCalledWith('follow-block:updated', {
      id: block.id,
      patch: { elementIds: [footer.id, free.id] },
    })
    expect(store.ui.activeDialog.name).toBeNull()
    store.history.undo()
    expect(store.followBlock.find(block.id)?.elementIds).toEqual([footer.id])
    store.history.redo()
    expect(store.followBlock.find(block.id)?.elementIds).toEqual([
      footer.id,
      free.id,
    ])
  })

  it('filters invalid joins and rejects invalid membership atomically', () => {
    const { block, footer, source, store } = createFixture()
    const free = required(store.element.add('rect'))
    const otherMember = required(store.element.add('rect'))
    const other = required(
      store.followBlock.create(store.page.activeId, [otherMember.id], {
        id: source.id,
        kind: 'element',
      }),
    )
    const repeated = required(store.element.add('rect'))
    store.repeatGroup.create(store.page.activeId, [repeated.id])
    expect(store.followBlock.getJoinable([free.id])).toHaveLength(2)
    expect(store.followBlock.getJoinable([footer.id, free.id])).toEqual([block])
    expect(store.followBlock.getJoinable([footer.id, otherMember.id])).toEqual(
      [],
    )
    expect(store.followBlock.getJoinable([source.id])).toEqual([])
    expect(store.followBlock.getJoinable([repeated.id])).toEqual([])
    store.page.add(210, 297)
    const foreign = required(store.element.add('rect'))
    expect(store.followBlock.getJoinable([foreign.id])).toEqual([])
    const original = JSON.stringify(store.document.data)
    const commit = vi.spyOn(store.history, 'commit')
    expect(store.followBlock.addMembers(block.id, [source.id])).toBe(false)
    expect(store.followBlock.addMembers(block.id, [otherMember.id])).toBe(false)
    expect(store.followBlock.addMembers(other.id, [footer.id])).toBe(false)
    expect(store.followBlock.addMembers(block.id, [footer.id])).toBe(false)
    expect(JSON.stringify(store.document.data)).toBe(original)
    expect(commit).not.toHaveBeenCalled()
  })

  it('manages relationships without requiring a selected member and retains filters after editing', async () => {
    const { block, store } = createFixture()
    store.selection.clear()
    const menuIds = ctx.commands.byGroup('layout').map((command) => command.id)
    expect(menuIds).toContain('data.manageFollowBlocks')
    expect(menuIds).not.toContain('data.createFollow')
    expect(menuIds).not.toContain('data.editFollow')
    expect(menuIds).not.toContain('data.removeFollow')
    await ctx.commands.execute('data.manageFollowBlocks')
    const dialogStub = defineComponent({
      props: { visible: Boolean },
      setup(props, { slots }) {
        return () => {
          return props.visible
            ? h('section', [slots.default?.(), slots.footer?.()])
            : null
        }
      },
    })
    const manager = mount(FollowManagerDialog, {
      global: { stubs: { BaseDialog: dialogStub } },
    })
    const settings = mount(FollowDialog, {
      global: { stubs: { BaseDialog: dialogStub } },
    })
    disposers.push(
      () => manager.unmount(),
      () => settings.unmount(),
    )
    const relationshipCell = required(manager.find('tbody tr').findAll('td')[1])
    expect(relationshipCell.text()).toContain('被跟随的目标元素Source')
    expect(relationshipCell.text()).toContain('跟随它的元素Footer')
    expect(relationshipCell.text()).toContain(`所属跟随区块：${block.name}`)
    expect(manager.text()).toContain('Footer')
    expect(manager.text()).toContain('2 mm')
    await manager.get('input').setValue('Source')
    await manager.get('button[aria-label="编辑跟随关系"]').trigger('click')
    await flushPromises()
    expect(store.ui.activeDialog).toMatchObject({
      groupId: block.id,
      name: 'follow',
      returnDialog: 'follow-manager',
    })
    const cancel = required(
      settings.findAll('button').find((button) => button.text() === '取消'),
    )
    await cancel.trigger('click')
    await flushPromises()
    expect(store.ui.activeDialog.name).toBe('follow-manager')
    expect(manager.get('input').element.value).toBe('Source')
    expect(manager.find('button[aria-label="解除跟随"]').exists()).toBe(false)
    await manager.get('button[aria-label="编辑跟随关系"]').trigger('click')
    await flushPromises()
    const remove = required(
      settings
        .findAll('button')
        .find((button) => button.text() === '整组解除跟随'),
    )
    await remove.trigger('click')
    await flushPromises()
    expect(store.followBlock.find(block.id)).toBeUndefined()
    store.history.undo()
    expect(store.followBlock.find(block.id)).toBeDefined()
  })

  it('detaches selected members independently and restores membership on undo', async () => {
    const { block, footer, store } = createFixture()
    const second = required(store.element.add('text', { name: 'Second' }))
    expect(store.followBlock.addMembers(block.id, [second.id])).toBe(true)
    disposers.push(bindStoreEvents(store, ctx.events))
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    store.selection.set([footer.id])
    await ctx.commands.execute('data.removeFollowMembers')
    expect(store.followBlock.find(block.id)?.elementIds).toEqual([second.id])
    expect(onEvent).toHaveBeenCalledWith('follow-block:updated', {
      id: block.id,
      patch: { elementIds: [second.id] },
    })
    store.history.undo()
    expect(store.followBlock.find(block.id)?.elementIds).toEqual([
      footer.id,
      second.id,
    ])
    store.selection.set([footer.id, second.id])
    await ctx.commands.execute('data.removeFollowMembers')
    expect(store.followBlock.find(block.id)).toBeUndefined()
    expect(store.element.get(footer.id)).toBeDefined()
  })

  it('opens creation from the manager without a selection and locates individual names', async () => {
    const { footer, source, store } = createFixture()
    store.selection.clear()
    await ctx.commands.execute('data.manageFollowBlocks')
    const manager = mount(FollowManagerDialog, {
      global: {
        stubs: {
          BaseDialog: defineComponent({
            setup(_props, { slots }) {
              return () => h('section', [slots.default?.(), slots.footer?.()])
            },
          }),
        },
      },
    })
    disposers.push(() => manager.unmount())
    const create = required(
      manager.findAll('button').find((button) => button.text() === '新建跟随'),
    )
    expect(create.attributes('disabled')).toBeUndefined()
    await create.trigger('click')
    expect(store.ui.activeDialog.name).toBe('follow')
    store.ui.openDialog('follow-manager')
    await nextTick()
    const target = required(
      manager.findAll('button').find((button) => button.text() === 'Source'),
    )
    await target.trigger('click')
    await flushPromises()
    expect(store.selection.ids).toEqual([source.id])
    store.ui.openDialog('follow-manager')
    await nextTick()
    const member = required(
      manager.findAll('button').find((button) => button.text() === 'Footer'),
    )
    await member.trigger('click')
    await flushPromises()
    expect(store.selection.ids).toEqual([footer.id])
  })

  it('leaves mixed multi-selection positions unchanged when creating a follow block', async () => {
    const { source, store } = createFixture()
    const second = required(
      store.element.add('text', { name: 'Second', y: 80 }),
    )
    const original = {
      footerY: store.element
        .getByPage(store.page.activeId)
        .find((node) => node.name === 'Footer')?.y,
      secondY: second.y,
    }
    store.selection.set([second.id, source.id])
    await ctx.commands.execute('data.createFollow')
    const wrapper = mount(FollowDialog, {
      global: {
        stubs: {
          BaseDialog: defineComponent({
            setup(_props, { slots }) {
              return () => h('section', [slots.default?.(), slots.footer?.()])
            },
          }),
        },
      },
    })
    disposers.push(() => wrapper.unmount())
    expect(wrapper.getComponent(DesignerForm).props('modelValue').gap).toBe(
      undefined,
    )
    const confirm = required(
      wrapper.findAll('button').find((button) => button.text() === '确定'),
    )
    await confirm.trigger('click')
    await flushPromises()
    expect(store.element.get(second.id)?.y).toBe(original.secondY)
    expect(
      store.element
        .getByPage(store.page.activeId)
        .find((node) => node.name === 'Footer')?.y,
    ).toBe(original.footerY)
  })

  it('creates atomically and supports undo and redo', () => {
    const { block, store } = createFixture()
    store.history.undo()
    expect(store.followBlock.list).toEqual([])
    store.history.redo()
    expect(store.followBlock.find(block.id)).toEqual(block)
  })

  it('rejects shared membership and cycles without adding history', () => {
    const { block, footer, source, store } = createFixture()
    expect(
      store.followBlock.create(store.page.activeId, [footer.id], {
        id: source.id,
        kind: 'element',
      }),
    ).toBeUndefined()
    expect(
      store.repeatGroup.create(store.page.activeId, [footer.id]),
    ).toBeNull()
    expect(
      store.followBlock.update(block.id, {
        gap: 2,
        name: 'Cycle',
        target: { id: block.id, kind: 'followBlock' },
      }),
    ).toBe(false)
    expect(store.followBlock.find(block.id)?.target.id).toBe(source.id)
  })

  it('removes dangling chains together with targets and restores everything on undo', () => {
    const { block, footer, source, store } = createFixture()
    const signature = required(store.element.add('text'))
    store.followBlock.create(store.page.activeId, [signature.id], {
      id: block.id,
      kind: 'followBlock',
    })
    store.element.removeIds([source.id])
    expect(store.followBlock.list).toEqual([])
    expect(store.element.get(footer.id)).toBeDefined()
    expect(store.element.get(signature.id)).toBeDefined()
    store.history.undo()
    expect(store.followBlock.list).toHaveLength(2)
  })

  it('rejects membership changes that invalidate existing targets without committing history', () => {
    const { block, source, store } = createFixture()
    const anchor = required(store.element.add('rect'))
    const original = JSON.stringify(store.document.data)
    const commit = vi.spyOn(store.history, 'commit')

    const created = store.followBlock.create(store.page.activeId, [source.id], {
      id: anchor.id,
      kind: 'element',
    })

    expect(created).toBeUndefined()
    expect(JSON.stringify(store.document.data)).toBe(original)
    expect(store.followBlock.find(block.id)).toBe(block)
    expect(commit).not.toHaveBeenCalled()
  })

  it('copies full relationships but does not attach a partial duplicate to its original target', () => {
    const { block, footer, source, store } = createFixture()
    store.element.duplicate([footer.id])
    expect(store.followBlock.list).toHaveLength(1)
    store.element.duplicate([footer.id, source.id])
    expect(store.followBlock.list).toHaveLength(2)
    const copy = required(
      store.followBlock.list.find((entry) => entry.id !== block.id),
    )
    expect(copy.elementIds).not.toContain(footer.id)
    expect(copy.target.id).not.toBe(source.id)
    expect(store.element.get(copy.target.id)).toBeDefined()
  })

  it('preserves complete repeat and follow references when copying or pasting a page selection', () => {
    const { block, footer, source, store } = createFixture()
    store.followBlock.remove(block.id)
    const group = required(
      store.repeatGroup.create(store.page.activeId, [source.id]),
    )
    store.repeatGroup.update(group.id, { collection: 'items' })
    store.followBlock.create(store.page.activeId, [footer.id], {
      id: group.id,
      kind: 'repeatGroup',
    })
    store.selection.set([source.id, footer.id])
    store.clipboard.copy()
    store.page.add(210, 297)
    store.clipboard.paste()
    const pasted = store.followBlock.getByPage(store.page.activeId)[0]
    expect(pasted.target.kind).toBe('repeatGroup')
    expect(pasted.target.id).not.toBe(group.id)
    expect(store.repeatGroup.find(pasted.target.id)?.pageId).toBe(
      store.page.activeId,
    )
    store.page.copy(store.page.activeId)
    expect(store.followBlock.getByPage(store.page.activeId)).toHaveLength(1)
    const copied = store.followBlock.getByPage(store.page.activeId)[0]
    expect(copied.target.id).not.toBe(pasted.target.id)
    store.page.remove(store.page.activeId)
    expect(store.followBlock.list.some((entry) => entry.id === copied.id)).toBe(
      false,
    )
  })

  it('routes creation and removal through commands and observable store actions', async () => {
    const { block, footer, store } = createFixture()
    disposers.push(bindStoreEvents(store, ctx.events))
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    store.selection.set([footer.id])
    await ctx.commands.execute('data.editFollow', block.id)
    expect(store.ui.activeDialog).toMatchObject({
      groupId: block.id,
      name: 'follow',
    })
    await ctx.commands.execute('data.removeFollow', block.id)
    expect(onEvent).toHaveBeenCalledWith(
      'action:followBlock.remove',
      expect.objectContaining({ args: [block.id] }),
    )
    expect(onEvent).toHaveBeenCalledWith('command:after', {
      args: [block.id],
      id: 'data.removeFollow',
    })
  })

  it('edits only on confirmation and filters illegal targets', async () => {
    const { block, store } = createFixture()
    await ctx.commands.execute('data.editFollow', block.id)
    const wrapper = mount(FollowDialog, {
      global: {
        stubs: {
          BaseDialog: defineComponent({
            setup(_props, { slots }) {
              return () => h('section', [slots.default?.(), slots.footer?.()])
            },
          }),
        },
      },
    })
    disposers.push(() => wrapper.unmount())
    const form = wrapper.getComponent(DesignerForm)
    const targetField = form
      .props('schema')
      .find((field) => 'field' in field && field.field === 'target')
    if (!targetField || !('field' in targetField)) {
      throw new Error('Missing target field')
    }
    const options =
      targetField.props && 'options' in targetField.props
        ? targetField.props.options
        : []
    expect(options).not.toContainEqual(
      expect.objectContaining({ value: `followBlock:${block.id}` }),
    )
    form.vm.$emit('update:modelValue', {
      gap: 7,
      name: 'Changed',
      target: `element:${block.target.id}`,
    })
    await nextTick()
    expect(block.gap).toBe(2)
    const confirm = required(
      wrapper.findAll('button').find((button) => button.text() === '确定'),
    )
    await confirm.trigger('click')
    await flushPromises()
    expect(store.followBlock.find(block.id)).toMatchObject({
      gap: 7,
      name: 'Changed',
    })
    expect(store.ui.activeDialog.name).toBeNull()
  })

  it('detaches follow references when their target becomes a repeat member', () => {
    const { footer, source, store } = createFixture()
    const group = required(
      store.repeatGroup.create(store.page.activeId, [source.id]),
    )
    expect(store.followBlock.list).toEqual([])
    expect(store.element.get(footer.id)).toBeDefined()
    store.history.undo()
    expect(store.followBlock.list).toHaveLength(1)
    expect(store.repeatGroup.find(group.id)).toBeUndefined()
  })
})

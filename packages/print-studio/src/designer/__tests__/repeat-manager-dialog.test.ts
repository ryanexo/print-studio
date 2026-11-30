// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import type { RepeatGroup } from '../../core/types'

import { registerBuiltinElements } from '../../elements'
import { installBuiltinCommands } from '../commands/builtins'
import { toMenuItems } from '../commands/menu-adapter'
import RepeatDialog from '../components/dialogs/repeat-dialog.vue'
import RepeatManagerDialog from '../components/dialogs/repeat-manager-dialog.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'
import { registerStageController } from '../services/stage-service'

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
const disposers: (() => void)[] = []
const dialogStub = defineComponent({
  props: { title: { required: true, type: String }, visible: Boolean },
  setup(props, { slots }) {
    return () => {
      return props.visible
        ? h('section', { 'aria-label': props.title }, [
            slots.default?.(),
            h('footer', slots.footer?.()),
          ])
        : null
    }
  },
})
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
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  disposers
    .splice(0)
    .reverse()
    .forEach((dispose) => dispose())
  registerStageController(null)
  disposePinia(pinia)
  vi.restoreAllMocks()
})

function addGroup(name: string, collection = 'orders.items'): RepeatGroup {
  const store = ctx.store()
  const element = store.element.add('text')
  if (!element) {
    throw new Error('Missing element')
  }
  const group = store.repeatGroup.create(store.page.activeId, [element.id])
  if (!group) {
    throw new Error('Missing repeat group')
  }
  store.repeatGroup.update(group.id, { collection, name })
  return group
}

function mountDialog(component = RepeatManagerDialog): VueWrapper {
  const wrapper = mount(component, {
    global: { stubs: { BaseDialog: dialogStub } },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('repeat group manager', () => {
  it('aborts suspended settings when the repeat group is removed', async () => {
    const store = ctx.store()
    const group = addGroup('Settings target')
    const template = store.template.create()
    const result = store.ui.dialogs.push('repeat', { groupId: group.id })
    store.navigation.enterTemplate(template.id)
    store.repeatGroup.remove(group.id)
    store.navigation.returnFromTemplate()

    expect(store.ui.activeDialog.name).toBeNull()
    expect(await result).toEqual({
      reason: 'invalid-context',
      status: 'aborted',
    })
  })

  it('moves bulk removal into the manager and confirms removal of the active page only', async () => {
    const store = ctx.store()
    const firstGroup = addGroup('第一页区块')
    store.page.add(210, 297, '第二页')
    const secondGroup = addGroup('第二页区块')
    expect(
      ctx.commands.byGroup('data').map((command) => command.id),
    ).not.toContain('data.removePageGroups')
    await ctx.commands.execute('data.manageRepeatGroups')
    const wrapper = mountDialog()
    const remove = wrapper
      .findAll('button')
      .find((button) => button.text() === '删除当前页所有循环区块')
    expect(remove).toBeDefined()
    await remove?.trigger('click')
    expect(store.repeatGroup.find(secondGroup.id)).toBeDefined()
    const confirmation = wrapper
      .findAllComponents(dialogStub)
      .find((dialog) => dialog.props('title') === '删除当前页所有循环区块')
    expect(confirmation?.text()).toContain('第二页')
    confirmation?.vm.$emit('confirm')
    await flushPromises()
    expect(store.repeatGroup.find(secondGroup.id)).toBeUndefined()
    expect(store.repeatGroup.find(firstGroup.id)).toBeDefined()
    expect(store.element.get(secondGroup.elementIds[0])).toBeDefined()
  })

  it('keeps the data menu fixed as groups grow and retains targeted settings', async () => {
    const menuBefore = ctx.commands.byGroup('data').flatMap((command) => {
      return toMenuItems(command, () => {})
    })
    for (let index = 0; index < 30; index += 1) {
      addGroup(`Group ${index}`)
    }
    const menuAfter = ctx.commands.byGroup('data').flatMap((command) => {
      return toMenuItems(command, () => {})
    })
    expect(menuAfter).toHaveLength(menuBefore.length)
    expect(
      menuAfter.filter(
        (item) => item.type === 'item' && item.label === '循环区块管理',
      ),
    ).toHaveLength(1)
    await ctx.commands.execute('data.manageRepeatGroups')
    expect(ctx.store().ui.activeDialog.name).toBe('repeat-manager')
    const group = ctx.store().repeatGroup.list[0]
    await ctx.commands.execute('data.editRepeatGroup', group.id)
    expect(ctx.store().ui.activeDialog).toMatchObject({
      groupId: group.id,
      name: 'repeat',
    })
  })

  it('searches names and arrays, combines page filters and shows empty results', async () => {
    const store = ctx.store()
    const firstPageId = store.page.activeId
    addGroup('商品明细')
    store.page.add(210, 297, '第二页')
    addGroup('客户列表', 'customers')
    await ctx.commands.execute('data.manageRepeatGroups')
    const wrapper = mountDialog()
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    await wrapper.get('input').setValue(' CUSTOMERS ')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.text()).toContain('客户列表')
    const select = wrapper.getComponent({ name: 'TSelect' })
    select.vm.$emit('update:modelValue', firstPageId)
    await nextTick()
    expect(wrapper.text()).toContain('没有匹配的循环区块')
    await wrapper.get('input').setValue('')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.text()).toContain('商品明细')
  })

  it('returns from settings without losing filters and saves only on confirmation', async () => {
    const group = addGroup('商品明细')
    await ctx.commands.execute('data.manageRepeatGroups')
    const manager = mountDialog()
    const settings = mountDialog(RepeatDialog)
    await manager.get('input').setValue('商品')
    await manager.get('button[aria-label="设置"]').trigger('click')
    await flushPromises()
    expect(ctx.store().ui.activeDialog.groupId).toBe(group.id)
    settings.getComponent(DesignerForm).vm.$emit('update:modelValue', {
      collection: group.collection,
      direction: 'page',
      name: '商品新版',
    })
    await nextTick()
    expect(group.name).toBe('商品明细')
    const confirm = settings
      .findAll('button')
      .find((button) => button.text() === '确定')
    await confirm?.trigger('click')
    await flushPromises()
    expect(ctx.store().ui.activeDialog.name).toBe('repeat-manager')
    expect(ctx.store().repeatGroup.find(group.id)?.direction).toBe('page')
    expect(manager.get('input').element.value).toBe('商品')
    expect(manager.text()).toContain('商品新版')
    await manager.get('button[aria-label="设置"]').trigger('click')
    await flushPromises()
    const cancel = settings
      .findAll('button')
      .find((button) => button.text() === '取消')
    await cancel?.trigger('click')
    expect(ctx.store().ui.activeDialog.name).toBe('repeat-manager')
  })

  it('confirms ungrouping, preserves members and supports undo', async () => {
    const store = ctx.store()
    const group = addGroup('商品明细')
    await ctx.commands.execute('data.manageRepeatGroups')
    const wrapper = mountDialog()
    await wrapper.get('button[aria-label="解除循环区块"]').trigger('click')
    const confirmation = wrapper.findAllComponents(dialogStub)[1]
    confirmation.vm.$emit('cancel')
    await nextTick()
    expect(store.repeatGroup.find(group.id)).toBeDefined()
    await wrapper.get('button[aria-label="解除循环区块"]').trigger('click')
    wrapper.findAllComponents(dialogStub)[1].vm.$emit('confirm')
    await flushPromises()
    expect(store.repeatGroup.find(group.id)).toBeUndefined()
    expect(store.element.get(group.elementIds[0])).toBeDefined()
    expect(wrapper.text()).toContain('文档中没有循环区块')
    store.history.undo()
    await nextTick()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('locates members on another page and exits template editing', async () => {
    const store = ctx.store()
    const firstPageId = store.page.activeId
    store.page.add(210, 297, '第二页')
    const group = addGroup('第二页区块')
    store.page.setActive(firstPageId)
    const template = store.template.create()
    store.template.enterEdit(template.id)
    const centerPages = vi.fn()
    registerStageController({
      centerPages,
      fitToViewport: vi.fn(),
      scrollToPage: vi.fn(),
      zoomReset: vi.fn(),
    })
    await ctx.commands.execute('data.manageRepeatGroups')
    const wrapper = mountDialog()
    await wrapper.get('button[aria-label="定位到画布"]').trigger('click')
    await flushPromises()
    expect(store.template.editingId).toBeNull()
    expect(store.page.activeId).toBe(group.pageId)
    expect(store.selection.ids).toEqual(group.elementIds)
    expect(store.ui.activeDialog.name).toBeNull()
    expect(centerPages).toHaveBeenCalledWith(store.page.get(group.pageId))
  })

  it('ignores stale group ids instead of opening a create dialog', async () => {
    await ctx.commands.execute('data.manageRepeatGroups')
    await ctx.commands.execute('data.editRepeatGroup', 'missing')
    await ctx.commands.execute('data.locateRepeatGroup', 'missing')
    expect(ctx.store().ui.activeDialog.name).toBe('repeat-manager')
  })

  it('routes manager actions through the existing command and store event flow', async () => {
    const group = addGroup('商品明细')
    disposers.push(bindStoreEvents(ctx.store(), ctx.events))
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    await ctx.commands.execute('data.manageRepeatGroups')
    expect(onEvent).toHaveBeenCalledWith('dialog:opened', {
      dialog: expect.objectContaining({ name: 'repeat-manager' }),
    })
    await ctx.commands.execute(
      'data.editRepeatGroup',
      group.id,
      ctx.store().ui.dialogSessionId,
    )
    expect(onEvent).toHaveBeenCalledWith('dialog:opened', {
      dialog: expect.objectContaining({
        groupId: group.id,
        name: 'repeat',
      }),
    })
    await ctx.commands.execute('data.removeRepeatGroup', group.id)
    expect(onEvent).toHaveBeenCalledWith(
      'action:repeatGroup.remove',
      expect.anything(),
    )
    expect(onEvent).toHaveBeenCalledWith('command:after', {
      args: [group.id],
      id: 'data.removeRepeatGroup',
    })
  })
})

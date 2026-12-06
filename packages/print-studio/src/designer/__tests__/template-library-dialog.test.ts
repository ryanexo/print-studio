import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import { registerBuiltinElements } from '../../elements'
import TemplateLibraryDialog from '../components/dialogs/template-library-dialog.vue'
import { getEditorContext } from '../context/editor-context'
import { builtinEventsPlugin } from '../plugins/domain-builtins'
import {
  templateLibraryPlugin,
  templateLibraryViewPlugin,
} from '../plugins/template-library'
// @vitest-environment jsdom
import { loadBuiltinDocument } from '../template-library/builtin-templates'

registerBuiltinElements()

const { loadFrame } = vi.hoisted(() => {
  return { loadFrame: vi.fn() }
})

vi.mock('../../core/render/frame', () => {
  return {
    loadFrameHtml: loadFrame,
  }
})

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
const dialogStub = defineComponent({
  props: { title: { required: true, type: String }, visible: Boolean },
  setup(props, { slots }) {
    return () => {
      return props.visible
        ? h('section', { 'aria-label': props.title }, [
            slots['header-actions']?.(),
            slots.default?.(),
            h('footer', slots.footer?.()),
          ])
        : null
    }
  },
})
let pinia: ReturnType<typeof createPinia>
let toast: ReturnType<typeof vi.spyOn>
let disposePlugin: (() => void) | void

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  const disposeDomain = templateLibraryPlugin.setup(ctx)
  const disposeView = templateLibraryViewPlugin.setup(ctx)
  disposePlugin = () => {
    disposeView?.()
    disposeDomain?.()
  }
  loadFrame.mockReset()
  loadFrame.mockResolvedValue(undefined)
  vi.spyOn(ctx.store().rendering, 'html').mockResolvedValue({
    execution: { durationMs: 1 },
    html: '<p>preview</p>',
    warnings: [],
  })
  toast = vi.spyOn(ctx.store().ui, 'toast')
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  disposePlugin?.()
  disposePinia(pinia)
  vi.restoreAllMocks()
})

async function mountDialog(): Promise<VueWrapper> {
  ctx.store().ui.openDialog('template-library')
  const wrapper = mount(TemplateLibraryDialog, {
    global: { stubs: { BaseDialog: dialogStub } },
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

async function clickButton(wrapper: VueWrapper, text: string): Promise<void> {
  const button = wrapper.findAll('button').find((candidate) => {
    return candidate.text() === text
  })
  if (!button) {
    throw new Error(`Missing button: ${text}`)
  }
  await button.trigger('click')
  await flushPromises()
}

function hasCard(wrapper: VueWrapper, name: string): boolean {
  return wrapper
    .findAll('button')
    .some((candidate) => candidate.text().includes(name))
}

async function clickCard(wrapper: VueWrapper, name: string): Promise<void> {
  const card = wrapper.findAll('button').find((candidate) => {
    return candidate.text().includes(name)
  })
  if (!card) {
    throw new Error(`Missing template card: ${name}`)
  }
  await card.trigger('click')
  await vi.dynamicImportSettled()
  await flushPromises()
}

describe('template library dialog', () => {
  it('previews a template with omitted defaults without changing its source or the editor document', async () => {
    vi.mocked(ctx.store().rendering.html).mockRestore()
    const loadFont = vi.fn().mockResolvedValue([])
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: loadFont },
    })
    const raw = await loadBuiltinDocument('welcome')
    const source = JSON.stringify(raw)
    const current = JSON.stringify(ctx.store().document.data)
    const disposeProvider = ctx.templateLibrary.register({
      id: 'sparse',
      list() {
        return [{ id: 'sparse.welcome', load: () => raw, name: '缺省属性模板' }]
      },
      title: () => '测试来源',
    })

    try {
      const wrapper = await mountDialog()
      await clickCard(wrapper, '缺省属性模板')
      await vi.waitFor(() => expect(loadFrame).toHaveBeenCalled())
      expect(loadFont).toHaveBeenCalledWith(
        expect.stringContaining('"Microsoft YaHei"'),
        expect.any(String),
      )
      expect(loadFrame.mock.calls[0][1]).toContain('PRINT')
      expect(wrapper.text()).not.toContain('预览失败')
      expect(JSON.stringify(raw)).toBe(source)
      expect(JSON.stringify(ctx.store().document.data)).toBe(current)
    } finally {
      disposeProvider()
      Reflect.deleteProperty(document, 'fonts')
    }
  })

  it('renders provider sections with entries and a summary line', async () => {
    const wrapper = await mountDialog()

    expect(wrapper.text()).toContain('内置模板')
    expect(wrapper.text()).toContain('欢迎模板（横向 A4）')
    expect(wrapper.text()).toContain('基础')
    expect(wrapper.text()).toContain('业务单据')
    expect(wrapper.text()).toContain('采购订单')
    expect(wrapper.text()).toContain('共 4 个模板 · 1 个来源')
  })

  it('filters entries by keyword and restores them after clearing', async () => {
    const wrapper = await mountDialog()

    await wrapper.find('input').setValue('报价')
    await flushPromises()
    expect(wrapper.text()).toContain('没有匹配「报价」的模板')
    expect(hasCard(wrapper, '欢迎模板')).toBe(false)

    await clickButton(wrapper, '清除筛选')
    expect(hasCard(wrapper, '欢迎模板（横向 A4）')).toBe(true)
  })

  it('searches categories and clears a selection hidden by filtering', async () => {
    const wrapper = await mountDialog()
    await clickCard(wrapper, '欢迎模板（横向 A4）')
    expect(wrapper.find('#apply').attributes('disabled')).toBeUndefined()

    await wrapper.find('input').setValue('基础')
    await flushPromises()
    expect(hasCard(wrapper, '欢迎模板（横向 A4）')).toBe(true)
    expect(wrapper.text()).toContain('找到 1 个模板')

    await wrapper.find('input').setValue('不存在')
    await flushPromises()
    expect(wrapper.find('#apply').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('找到 0 个模板')
    expect(wrapper.text()).toContain('选择模板查看预览')
  })

  it('filters by category and switches between card and list views', async () => {
    const wrapper = await mountDialog()
    await clickButton(wrapper, '基础1')
    expect(hasCard(wrapper, '欢迎模板（横向 A4）')).toBe(true)
    expect(wrapper.text()).toContain('找到 1 个模板')

    await clickButton(wrapper, '列表')
    expect(
      wrapper
        .find('[data-component="template-library__cards"][data-view="list"]')
        .exists(),
    ).toBe(true)
    await clickButton(wrapper, '卡片')
    expect(
      wrapper
        .find('[data-component="template-library__cards"][data-view="list"]')
        .exists(),
    ).toBe(false)
  })

  it('shows a retryable failure block for broken providers without hiding others', async () => {
    const disposeProvider = ctx.templateLibrary.register({
      id: 'broken',
      list() {
        throw new Error('provider offline')
      },
      title: () => '损坏来源',
    })

    try {
      const wrapper = await mountDialog()
      expect(wrapper.text()).toContain('「损坏来源」加载失败')
      expect(wrapper.text()).toContain('重试')
      expect(hasCard(wrapper, '欢迎模板（横向 A4）')).toBe(true)
    } finally {
      disposeProvider()
    }
  })

  it('updates template actions and catalog when a provider plugin is installed or removed', async () => {
    const disposeEvents = builtinEventsPlugin.setup(ctx)
    const create = vi.fn(async () => {})
    const list = vi.fn(async () => [])
    const name = 'test:mutable-provider'

    try {
      const wrapper = await mountDialog()
      expect(wrapper.text()).not.toContain('保存当前文档')

      ctx.plugins.use({
        manifest: {
          apiVersion: '1.0',
          id: name,
          permissions: ['templates'],
          version: '1.0.0',
        },
        setup(context) {
          return context.templateLibrary.register({
            create,
            id: name,
            list,
            title: () => '动态来源',
          })
        },
      })
      await flushPromises()
      expect(wrapper.text()).toContain('保存当前文档')
      expect(wrapper.text()).toContain('上传模板')
      expect(wrapper.text()).toContain('动态来源')
      expect(list).toHaveBeenCalledOnce()

      await clickButton(wrapper, '保存当前文档')
      expect(create).toHaveBeenCalledWith(ctx.store().document.getDocument())

      ctx.plugins.dispose(name)
      await flushPromises()
      expect(wrapper.text()).not.toContain('保存当前文档')
      expect(wrapper.text()).not.toContain('上传模板')
      expect(wrapper.text()).not.toContain('动态来源')
    } finally {
      ctx.plugins.dispose(name)
      disposeEvents?.()
    }
  })

  it('confirms in a dialog before replacing an unsaved document', async () => {
    const wrapper = await mountDialog()
    ctx.store().document.rename('未保存的修改')
    expect(ctx.store().document.dirty).toBe(true)

    const applyButton = () => {
      return wrapper.find('#apply')
    }
    // 未选中时应用按钮禁用
    expect(applyButton().attributes('disabled')).toBeDefined()

    const card = wrapper
      .findAll('button')
      .find((candidate) => candidate.text().includes('欢迎模板'))
    expect(card).toBeDefined()
    await clickCard(wrapper, '欢迎模板（横向 A4）')

    // 选中后元信息与预览渲染到位
    expect(wrapper.text()).toContain('1 页')
    expect(wrapper.text()).toContain('297 × 210 mm')
    expect(loadFrame).toHaveBeenCalled()
    expect(applyButton().attributes('disabled')).toBeUndefined()

    await applyButton().trigger('click')
    let confirmation = wrapper.findAllComponents(dialogStub)[1]
    expect(confirmation.props('title')).toBe('确认替换文档')
    expect(confirmation.text()).toContain('未保存的修改会丢失')
    expect(applyButton().text()).toBe('使用模板')
    expect(ctx.store().document.data.name).toBe('未保存的修改')

    confirmation.vm.$emit('cancel')
    await flushPromises()
    expect(wrapper.findAllComponents(dialogStub)).toHaveLength(1)
    expect(ctx.store().document.data.name).toBe('未保存的修改')

    await applyButton().trigger('click')
    confirmation = wrapper.findAllComponents(dialogStub)[1]
    confirmation.vm.$emit('confirm')
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(ctx.store().document.data.pages[0]).toMatchObject({
      height: 210,
      width: 297,
    })
    expect(ctx.store().ui.activeDialog.name).toBeNull()
    expect(toast).toHaveBeenCalledWith(
      '已应用模板「欢迎模板（横向 A4）」',
      'success',
    )
  })
})

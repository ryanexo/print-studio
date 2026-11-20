// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'

import { i18n } from '@/locales/runtime'
import { penToolPlugin } from '@/plugins/pen/pen-plugin'

import StatusHints from '../components/panels/status-hints.vue'
import {
  createEditorRuntime,
  EditorContextKey,
} from '../context/editor-runtime'

describe('status hints', () => {
  it('follows tool hints and selection capabilities', async () => {
    const context = createEditorRuntime({ persistPreferences: false })
    context.use(penToolPlugin)
    const store = context.store()
    const wrapper = mount(StatusHints, {
      global: { provide: { [EditorContextKey as symbol]: context } },
    })
    try {
      store.view.setTool('element:rect')
      await nextTick()
      expect(wrapper.text()).toContain('拖动绘制矩形')

      store.view.setTool('element:pen-path')
      await nextTick()
      expect(wrapper.text()).toContain('单击添加锚点')

      const rect = store.element.add('rect')
      const line = store.element.add('line')
      const text = store.element.add('text')
      const pen = store.element.add('pen-path')
      if (!rect || !line || !text || !pen) {
        throw new Error('Missing test elements')
      }
      store.view.setTool('select')
      store.selection.set([rect.id])
      await nextTick()
      expect(wrapper.text()).toContain('调整尺寸')
      store.selection.set([line.id])
      await nextTick()
      expect(wrapper.text()).toContain('拖动端点')
      store.selection.set([text.id])
      await nextTick()
      expect(wrapper.text()).toContain('双击元素编辑内容')
      store.selection.set([pen.id])
      await nextTick()
      expect(wrapper.text()).toContain('拖动方形锚点')
      store.view.updateSettings({ previewWithData: true })
      await nextTick()
      expect(wrapper.text()).not.toContain('拖动方形锚点')
      store.view.updateSettings({ previewWithData: false })
      store.view.setSpacePanning(true)
      await nextTick()
      expect(wrapper.text()).toContain('拖动以平移画布')
      store.view.setSpacePanning(false)
      store.selection.set([rect.id, line.id])
      await nextTick()
      expect(wrapper.text()).toContain('拖动选区移动')
      store.element.update(rect.id, { locked: true })
      store.selection.set([rect.id])
      await nextTick()
      expect(wrapper.text()).toContain('元素已锁定')
    } finally {
      wrapper.unmount()
      context.dispose?.()
    }
  })

  it('gives active plugin overrides priority and restores the tool hint on release', async () => {
    const context = createEditorRuntime({ persistPreferences: false })
    const active = ref(false)
    const overrideHint = ref('插件提示')
    let release = () => {}
    context.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:tool-hint',
        permissions: ['panels'],
        version: '1.0.0',
      },
      setup(plugin) {
        release = plugin.extensions.contribute({
          apiVersion: '1.0',
          id: 'hint',
          order: -1,
          point: 'designer.tool.hint',
          value: () => (active.value ? overrideHint.value : undefined),
        })
        plugin.extensions.contribute({
          apiVersion: '1.0',
          id: 'fallback',
          point: 'designer.tool.hint',
          value: () => (active.value ? '后续插件提示' : undefined),
        })
      },
    })
    const wrapper = mount(StatusHints, {
      global: { provide: { [EditorContextKey as symbol]: context } },
    })
    try {
      context.store().view.setTool('element:rect')
      await nextTick()
      expect(wrapper.text()).toContain('拖动绘制矩形')
      active.value = true
      await nextTick()
      expect(wrapper.text()).toBe('插件提示')
      overrideHint.value = ''
      await nextTick()
      expect(wrapper.text()).toBe('')
      release()
      await nextTick()
      expect(wrapper.text()).toBe('后续插件提示')
      context.plugins.dispose('test:tool-hint')
      await nextTick()
      expect(wrapper.text()).toContain('拖动绘制矩形')
    } finally {
      wrapper.unmount()
      context.dispose?.()
    }
  })

  it('reacts to locale changes and honors empty element edit hints', async () => {
    const context = createEditorRuntime({ persistPreferences: false })
    const originalLocale = i18n.global.locale.value
    const testLocale = 'status-hints-test'
    i18n.global.setLocaleMessage(testLocale, {
      designer: { statusHints: { selection: 'Move or resize the element.' } },
    })
    const wrapper = mount(StatusHints, {
      global: { provide: { [EditorContextKey as symbol]: context } },
    })
    try {
      const rectangle = context.store().element.add('rect')
      if (!rectangle) {
        throw new Error('Missing test element')
      }
      context.store().view.setTool('select')
      context.store().selection.set([rectangle.id])
      await nextTick()
      expect(wrapper.text()).toContain('调整尺寸')
      i18n.global.locale.value = testLocale
      await nextTick()
      expect(wrapper.text()).toBe('Move or resize the element.')

      const definition = context.elements.get('rect')
      if (!definition) {
        throw new Error('Missing test element definition')
      }
      context.elements.register({
        ...definition,
        toolHints: { edit: '' },
        type: 'empty-hint',
      })
      const customElement = context.store().element.add('empty-hint')
      if (!customElement) {
        throw new Error('Missing custom test element')
      }
      context.store().selection.set([customElement.id])
      await nextTick()
      expect(wrapper.text()).toBe('')
    } finally {
      wrapper.unmount()
      context.dispose?.()
      i18n.global.locale.value = originalLocale
      i18n.global.setLocaleMessage(testLocale, {})
    }
  })
})

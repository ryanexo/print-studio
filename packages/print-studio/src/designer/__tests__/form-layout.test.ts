import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FormItem, Input, Switch } from 'tdesign-vue-next'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { h } from 'vue'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import DesignerField from '../components/forms/designer-field.vue'

registerBuiltinElements()

const presentationCss = readFileSync(
  resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../components/forms/form-presentation.css',
  ),
  'utf8',
)
let style: HTMLStyleElement

beforeEach(() => {
  style = document.createElement('style')
  // jsdom 31 起按规范解析 var()，未定义的 TDesign 令牌会使 min-height 回退 auto，
  // 故测试环境注入真实应用中由 TDesign 提供的令牌值
  style.textContent = `${presentationCss}\n:root { --td-comp-size-m: 32px; }`
  document.head.append(style)
})

afterEach(() => {
  style.remove()
})

describe('shared designer field layout', () => {
  it('does not reserve label space for an unlabeled composite field', () => {
    const wrapper = mount(DesignerField, {
      attrs: { 'data-part': 'test-field' },
      global: { components: { TFormItem: FormItem } },
      props: { label: '', stacked: true },
      slots: { default: () => h(Input) },
    })

    expect(wrapper.attributes('data-component')).toBe('designer-field')
    expect(wrapper.attributes('data-part')).toBe('test-field')
    expect(wrapper.find('.t-form__label').exists()).toBe(false)
    const controls = wrapper.get('.t-form__controls').element as HTMLElement
    expect(controls.style.marginLeft).toBe('')
    wrapper.unmount()
  })

  it('aligns horizontal labels to the control height', () => {
    const wrapper = mount(DesignerField, {
      attachTo: document.body,
      global: { components: { TFormItem: FormItem } },
      props: { label: 'Field' },
      slots: { default: () => h(Input) },
    })

    const label = getComputedStyle(wrapper.get('.t-form__label').element)
    expect(label.display).toBe('flex')
    expect(label.alignItems).toBe('center')
    expect(label.justifyContent).toBe('flex-end')
    expect(label.minHeight).toBe('32px')
    wrapper.unmount()
  })

  it.each([false, true])(
    'centers controls without inline baselines when stacked is %s',
    (stacked) => {
      const wrapper = mount(DesignerField, {
        attachTo: document.body,
        global: { components: { TFormItem: FormItem } },
        props: { help: 'Field help', label: 'Field', stacked },
        slots: {
          actions: () => h('button', 'Action'),
          default: () => [h(Switch), h(Input), h('div', 'Feedback')],
        },
      })

      const control = wrapper.get('[data-component="designer-field__control"]')
      const layout = getComputedStyle(control.element)
      expect(layout.display).toBe('grid')
      expect(layout.alignItems).toBe('center')
      expect(layout.minHeight).toBe('32px')
      expect(
        getComputedStyle(wrapper.get('.t-switch').element).justifySelf,
      ).toBe('start')
      expect(control.element.children).toHaveLength(3)
      expect(control.text()).toBe('Feedback')
      expect(
        wrapper.get('[data-component="designer-field__actions"]').text(),
      ).toBe('Action')
      expect(wrapper.get('.t-input__help').text()).toBe('Field help')
      wrapper.unmount()
    },
  )
})

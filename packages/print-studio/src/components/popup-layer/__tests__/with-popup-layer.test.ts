// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { Dropdown, Select } from 'tdesign-vue-next'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

import { ZIndexKey } from '../../../composables/use-z-index'
import { createZIndexState, ZIndexManager } from '../../../core/z-index'
import { PopupLayerSelect } from '../popup-layer-select'
import { withPopupLayer } from '../with-popup-layer'

describe('withPopupLayer', () => {
  it('preserves Select default values when the model is uncontrolled', () => {
    const wrapper = mount(PopupLayerSelect, {
      attrs: {
        defaultValue: 'default',
        options: [{ label: '默认选项', value: 'default' }],
      },
    })
    try {
      expect(wrapper.get('input').element.value).toBe('默认选项')
    } finally {
      wrapper.unmount()
    }
  })

  it('allocates select popups above their dialog, preserves events and releases on unmount', async () => {
    const state = reactive(createZIndexState())
    const manager = new ZIndexManager(state)
    const dialog = manager.open({ zIndex: 8000 })
    const onVisible = vi.fn()
    const wrapper = mount(PopupLayerSelect, {
      attrs: { onPopupVisibleChange: onVisible },
      global: { provide: { [ZIndexKey]: manager } },
      props: { modelValue: 'selected' },
    })
    try {
      const control = wrapper.findComponent(Select)
      control.vm.$emit('popup-visible-change', true, {})
      await nextTick()
      expect(control.props('popupProps')?.zIndex).toBe(8001)
      expect(onVisible).toHaveBeenCalledWith(true, {})
      expect(manager.isTop(dialog)).toBe(false)
      control.vm.$emit('update:modelValue', 'changed')
      expect(wrapper.emitted('update:modelValue')).toEqual([['changed']])

      control.vm.$emit('popup-visible-change', false, {})
      await nextTick()
      expect(manager.isTop(dialog)).toBe(true)
      control.vm.$emit('popup-visible-change', true, {})
      await nextTick()
      expect(control.props('popupProps')?.zIndex).toBe(8002)
    } finally {
      wrapper.unmount()
    }

    expect(state.entries).toHaveLength(1)
  })

  it('adapts popupProps events and explicit values without losing the original callback', async () => {
    const state = reactive(createZIndexState())
    const manager = new ZIndexManager(state)
    const onVisible = vi.fn()
    const wrapper = mount(withPopupLayer(Dropdown), {
      global: { provide: { [ZIndexKey]: manager } },
      props: { popupProps: { onVisibleChange: onVisible, zIndex: 9000 } },
      slots: { default: '<button>Open</button>' },
    })
    try {
      const dropdown = wrapper.findComponent(Dropdown)
      dropdown.props('popupProps')?.onVisibleChange?.(true, {})
      await nextTick()
      expect(dropdown.props('popupProps')?.zIndex).toBe(9000)
      expect(onVisible).toHaveBeenCalledWith(true, {})
      expect(manager.nextZIndex()).toBe(9001)
      dropdown.props('popupProps')?.onVisibleChange?.(false, {})
      expect(state.entries).toHaveLength(0)
    } finally {
      wrapper.unmount()
    }
  })
})

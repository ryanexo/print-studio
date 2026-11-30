// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, reactive, ref } from 'vue'

import type { ZIndexOptions } from '../../core/z-index'

import { createZIndexStore } from '../../designer/stores/z-index-store'
import { useZIndex, ZIndexKey } from '../use-z-index'

describe('useZIndex', () => {
  it('tracks reactive overrides without reallocating when visibility remains unchanged', () => {
    setActivePinia(createPinia())
    const store = createZIndexStore()
    const count = ref(1)
    const options = reactive<ZIndexOptions>({})
    const Harness = defineComponent({
      setup() {
        useZIndex(() => count.value > 0, options)
        return () => h('div')
      },
    })
    const wrapper = mount(Harness, {
      global: { provide: { [ZIndexKey]: store } },
    })
    try {
      expect(store.currentZIndex).toBe(2001)
      count.value = 2
      expect(store.currentZIndex).toBe(2001)
      options.zIndex = 8000
      expect(store.currentZIndex).toBe(8000)
      expect(store.state.entries).toHaveLength(1)
      expect(store.state.entries[0]?.zIndex).toBe(8000)
    } finally {
      wrapper.unmount()
    }
  })

  it('registers on open, reallocates on reopen, promotes and releases on unmount', async () => {
    setActivePinia(createPinia())
    const store = createZIndexStore()
    const visible = ref(false)
    const Harness = defineComponent({
      render() {
        return h('div', { style: { zIndex: this.zIndex } })
      },
      setup() {
        const overlay = useZIndex(visible)
        return { ...overlay }
      },
    })
    const options = { global: { provide: { [ZIndexKey]: store } } }
    const parent = mount(Harness, options)
    expect(store.state.entries).toHaveLength(0)
    visible.value = true
    const child = mount(Harness, options)
    expect(store.state.entries).toHaveLength(2)
    expect(parent.vm.zIndex).toBe(2001)
    expect(child.vm.zIndex).toBe(2002)
    expect(child.vm.isTop).toBe(true)
    parent.vm.bringToFront()
    expect(parent.vm.zIndex).toBe(2003)
    expect(child.vm.isTop).toBe(false)
    child.unmount()
    visible.value = false
    expect(store.state.entries).toHaveLength(0)
    expect(parent.vm.zIndex).toBe(2003)
    visible.value = true
    expect(parent.vm.zIndex).toBe(2004)
    parent.unmount()
    expect(store.state.entries).toHaveLength(0)
  })
})

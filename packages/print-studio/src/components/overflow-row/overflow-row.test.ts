// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, onBeforeUnmount, onMounted } from 'vue'

import OverflowRow from './overflow-row.vue'

const observer = vi.hoisted(() => {
  return { measure: () => {} }
})
vi.mock('@vueuse/core', () => {
  return {
    useResizeObserver: (_targets: unknown, callback: () => void) => {
      observer.measure = callback
    },
  }
})

const wrappers: ReturnType<typeof mount>[] = []

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('overflow row', () => {
  it('preserves ordered fields and their instances across overflow and expansion', async () => {
    let pendingFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pendingFrame = callback
      return 1
    })
    function resize(): void {
      observer.measure()
      const callback = pendingFrame
      pendingFrame = undefined
      callback?.(0)
    }
    let availableWidth = 230
    let fieldWidth = 100
    let mounted = 0
    let unmounted = 0
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
      () => availableWidth,
    )
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        return {
          width: this.matches('[data-component="overflow-row__trigger"]')
            ? 60
            : fieldWidth,
        } as DOMRect
      },
    )
    const Field = defineComponent({
      props: { fieldKey: { required: true, type: String } },
      setup(props) {
        onMounted(() => mounted++)
        onBeforeUnmount(() => unmounted++)
        return () => h('input', { 'data-field': props.fieldKey })
      },
    })
    const Popup = defineComponent({
      setup(_props, { slots }) {
        return () => h('div', [slots.default?.(), slots.content?.()])
      },
    })
    const wrapper = mount(OverflowRow, {
      global: { stubs: { 't-button': true, 't-popup': Popup } },
      props: {
        items: [{ key: 'first' }, { key: 'second' }, { key: 'third' }],
        moreLabel: 'More',
      },
      slots: {
        default: ({ item }: { item: { key: string } }) =>
          h(Field, { fieldKey: item.key }),
      },
    })
    wrappers.push(wrapper)
    await nextTick()
    resize()
    await nextTick()
    expect(
      wrapper
        .findAll(
          '[data-component="overflow-row"] > [data-component="overflow-row__item"] input',
        )
        .map((input) => input.attributes('data-field')),
    ).toEqual(['first'])
    const second = wrapper.get(
      '[data-component="overflow-row__popup"] [data-field="second"]',
    ).element as HTMLInputElement
    second.value = 'unfinished edit'
    expect(
      wrapper
        .findAll('[data-component="overflow-row__popup"] input')
        .map((input) => input.attributes('data-field')),
    ).toEqual(['second', 'third'])
    availableWidth = 70
    resize()
    await nextTick()
    expect(
      wrapper
        .findAll('[data-component="overflow-row__popup"] input')
        .map((input) => input.attributes('data-field')),
    ).toEqual(['first', 'second', 'third'])
    availableWidth = 400
    resize()
    await nextTick()
    expect(
      wrapper.findAll(
        '[data-component="overflow-row"] > [data-component="overflow-row__item"] input',
      ),
    ).toHaveLength(3)
    expect(wrapper.get('[data-field="second"]').element).toBe(second)
    expect(second.value).toBe('unfinished edit')
    availableWidth = 70
    resize()
    await nextTick()
    expect(
      wrapper.findAll('[data-component="overflow-row__popup"] input'),
    ).toHaveLength(3)
    expect(mounted).toBe(3)
    expect(unmounted).toBe(0)

    fieldWidth = 180
    availableWidth = 400
    resize()
    await nextTick()
    expect(
      wrapper
        .findAll(
          '[data-component="overflow-row"] > [data-component="overflow-row__item"] input',
        )
        .map((input) => input.attributes('data-field')),
    ).toEqual(['first'])
    expect(wrapper.get('[data-field="second"]').element).toBe(second)
  })
})

// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h, nextTick } from 'vue'

import FormBlockAction from '../components/ui/form-block-action.vue'
import FormBlock from '../components/ui/form-block.vue'

describe('form block', () => {
  it('groups all actions separately from the title and scrolling content', () => {
    const wrapper = mount(FormBlock, {
      props: { hint: 'Section hint', title: 'Section title' },
      slots: {
        actions: function () {
          return [
            h('button', { type: 'button' }, 'First'),
            h('button', { type: 'button' }, 'Second'),
          ]
        },
        default: function () {
          return h('input', { 'aria-label': 'Section content' })
        },
      },
    })

    const header = wrapper.get('[data-component="form-block__header"]')
    expect(header.get('[data-test-part="form-block__title"]').text()).toBe(
      'Section title',
    )
    expect(
      header.get('[data-test-part="form-block__actions"]').findAll('button'),
    ).toHaveLength(2)
    expect(header.find('input').exists()).toBe(false)
    expect(header.text()).not.toContain('Section hint')
    const content = wrapper.get('[data-component="form-block__content"]')
    expect(content.classes()).toContain('py-2')
    expect(content.find('input').exists()).toBe(true)
    expect(wrapper.get('input').attributes('aria-label')).toBe(
      'Section content',
    )
    wrapper.unmount()
  })

  it('moves actions declared by content into its own header', async () => {
    const wrapper = mount(FormBlock, {
      props: { title: 'Section title' },
      slots: {
        default: function () {
          return h(FormBlockAction, null, {
            default: () => h('button', { type: 'button' }, 'Add'),
          })
        },
      },
    })
    await nextTick()
    expect(
      wrapper.get('[data-test-part="form-block__actions"] button').text(),
    ).toBe('Add')
    expect(
      wrapper
        .get('[data-component="form-block__content"]')
        .find('button')
        .exists(),
    ).toBe(false)
    wrapper.unmount()
  })

  it('keeps the action target empty and preserves flush content layout', () => {
    const wrapper = mount(FormBlock, {
      props: { flush: true, title: 'Section title' },
      slots: { default: '<div data-content />' },
    })

    expect(
      wrapper
        .get('[data-test-part="form-block__actions"]')
        .element.matches(':empty'),
    ).toBe(true)
    expect(
      wrapper.get('[data-component="form-block__content"]').classes(),
    ).not.toContain('py-2')
    expect(
      wrapper.get('[data-content]').element.parentElement?.classList,
    ).toContain('flex-1')
    wrapper.unmount()
  })
})

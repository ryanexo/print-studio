import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { h } from 'vue'

// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

import { installDomainCommands } from '../commands/domain-commands'
import PagesPanel from '../components/panels/pages-panel.vue'
import FormBlock from '../components/ui/form-block.vue'
import { getEditorContext } from '../context/editor-context'

registerBuiltinElements()

let pinia: ReturnType<typeof createPinia>
let disposeCommands: () => void

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  disposeCommands = installDomainCommands(getEditorContext())
})

afterEach(() => {
  disposePinia(pinia)
  disposeCommands()
})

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

    const header = wrapper.get('.form-block__header')
    expect(header.get('.form-block__title').text()).toBe('Section title')
    expect(header.get('.form-block__actions').findAll('button')).toHaveLength(2)
    expect(header.find('input').exists()).toBe(false)
    expect(header.text()).not.toContain('Section hint')
    const content = wrapper.get('.form-block__content')
    expect(content.classes()).toContain('py-2')
    expect(content.find('input').exists()).toBe(true)
    expect(wrapper.get('input').attributes('aria-label')).toBe(
      'Section content',
    )
    wrapper.unmount()
  })

  it('omits an empty action container and preserves flush content layout', () => {
    const wrapper = mount(FormBlock, {
      props: { flush: true, title: 'Section title' },
      slots: { default: '<div data-content />' },
    })

    expect(wrapper.find('.form-block__actions').exists()).toBe(false)
    expect(wrapper.get('.form-block__content').classes()).not.toContain('py-2')
    expect(
      wrapper.get('[data-content]').element.parentElement?.classList,
    ).toContain('flex-1')
    wrapper.unmount()
  })

  it('keeps page sections in normal flow and groups working template actions', async () => {
    const store = getEditorContext().store()
    store.document.create()
    const wrapper = mount(PagesPanel)
    const sections = wrapper.findAllComponents(FormBlock)

    expect(sections).toHaveLength(2)
    for (const section of sections) {
      expect(section.classes()).not.toContain('sticky')
      expect(section.classes()).not.toContain('z-panel-heading')
    }
    const actions = sections[0].get('.form-block__actions').findAll('button')
    expect(actions).toHaveLength(2)

    const initialTemplates = store.template.list.length
    await actions[1].trigger('click')
    expect(store.template.list).toHaveLength(initialTemplates + 1)
    await actions[0].trigger('click')
    expect(store.template.list).toHaveLength(initialTemplates + 2)
    expect(
      sections[1].get('.form-block__actions').findAll('button'),
    ).toHaveLength(1)
    wrapper.unmount()
  })
})

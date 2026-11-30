import { mount } from '@vue/test-utils'
import { CloseIcon, LockOffIcon, LockOnIcon } from 'tdesign-icons-vue-next'
import { describe, expect, it } from 'vitest'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import Icon from '../components/ui/icon.vue'
import { ICON_COMPONENTS } from '../components/ui/icons'

registerBuiltinElements()

describe('designer icons', () => {
  it.each(Object.keys(ICON_COMPONENTS))(
    'renders %s as a local TDesign icon',
    (name) => {
      const wrapper = mount(Icon, {
        attrs: { class: 'h-4 w-4', 'data-testid': 'designer-icon' },
        props: { name },
      })
      const svg = wrapper.get('svg')

      expect(svg.classes()).toContain('t-icon')
      expect(svg.classes()).toContain('h-4')
      expect(svg.classes()).toContain('w-4')
      expect(svg.attributes('aria-hidden')).toBe('true')
      expect(svg.attributes('data-testid')).toBe('designer-icon')
      expect(
        svg
          .find('path, circle, rect, line, polyline, polygon, ellipse')
          .exists(),
      ).toBe(true)
      expect(svg.find('use').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it('uses the imported component', () => {
    const wrapper = mount(Icon, { props: { name: 'close' } })

    expect(wrapper.findComponent(CloseIcon).exists()).toBe(true)
    wrapper.unmount()
  })

  it('updates the component when the icon name changes', async () => {
    const wrapper = mount(Icon, { props: { name: 'lock' } })

    expect(wrapper.findComponent(LockOnIcon).exists()).toBe(true)
    await wrapper.setProps({ name: 'unlock' })
    expect(wrapper.findComponent(LockOnIcon).exists()).toBe(false)
    expect(wrapper.findComponent(LockOffIcon).exists()).toBe(true)
    wrapper.unmount()
  })

  it('does not render an unknown icon', () => {
    const wrapper = mount(Icon, { props: { name: 'unknown-icon' } })

    expect(wrapper.find('svg').exists()).toBe(false)
    wrapper.unmount()
  })
})

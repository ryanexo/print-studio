// @vitest-environment jsdom
import type { DropdownOption } from 'tdesign-vue-next'
import type { PropType } from 'vue'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import type { ButtonGroupProps } from '../types/button-group'

import { ButtonGroup } from '../index'

/**
 * TButton 替身：把关键字段渲染成 DOM 属性，隔离测试组件自身的合并与事件逻辑
 */
const TButtonStub = defineComponent({
  emits: ['click'],
  name: 'TButtonStub',
  props: {
    disabled: {
      default: undefined,
      type: Boolean as PropType<boolean | undefined>,
    },
    id: {
      default: undefined,
      type: String,
    },
    loading: {
      default: undefined,
      type: Boolean as PropType<boolean | undefined>,
    },
    size: {
      default: undefined,
      type: String,
    },
  },
  setup(props, { emit, slots }) {
    function handleClick(event: MouseEvent) {
      emit('click', event)
    }

    return () =>
      h(
        'button',
        {
          'data-disabled': props.disabled === true ? '' : undefined,
          'data-loading': props.loading === true ? '' : undefined,
          'data-size': props.size,
          id: props.id,
          onClick: handleClick,
        },
        slots.default?.(),
      )
  },
})

/**
 * TDropdown 替身：把 options 渲染成可点击的选项按钮，并模拟
 * TDesign 真实行为（菜单项自身 onClick 与 Dropdown 级 onClick 均触发）
 */
const TDropdownStub = defineComponent({
  name: 'TDropdownStub',
  props: {
    onClick: {
      default: undefined,
      type: Function as PropType<
        (dropdownItem: DropdownOption, context: { e: MouseEvent }) => void
      >,
    },
    options: {
      default: undefined,
      type: Array as PropType<DropdownOption[]>,
    },
  },
  setup(props, { slots }) {
    function handleOptionClick(option: DropdownOption, event: MouseEvent) {
      option.onClick?.(option.value, { e: event })
      props.onClick?.(option, { e: event })
    }

    return () => [
      h(
        'div',
        { class: 'dropdown-options-stub' },
        (props.options ?? []).map((option) =>
          h(
            'button',
            {
              class: 'dropdown-option-stub',
              'data-value': String(option.value),
              onClick: (event: MouseEvent) => handleOptionClick(option, event),
            },
            [String(option.content)],
          ),
        ),
      ),
      slots.default?.(),
    ]
  },
})

function mountGroup(props: Partial<ButtonGroupProps>) {
  return mount(ButtonGroup, {
    global: { stubs: { TButton: TButtonStub, TDropdown: TDropdownStub } },
    props: props as ButtonGroupProps,
  })
}

describe('组级状态合并', () => {
  it('disabled=true 强制置灰所有按钮，包括按钮级 disabled=false', () => {
    const wrapper = mountGroup({
      actions: [
        { disabled: false, id: 'save', text: '保存' },
        { id: 'cancel', text: '取消' },
      ],
      disabled: true,
    })

    const buttons = wrapper.findAll('button')

    expect(buttons[0]?.attributes('data-disabled')).toBe('')
    expect(buttons[1]?.attributes('data-disabled')).toBe('')
  })

  it('disabled=false 不覆盖按钮级 disabled=true', () => {
    const wrapper = mountGroup({
      actions: [{ disabled: true, id: 'delete', text: '删除' }],
      disabled: false,
    })

    expect(wrapper.find('button').attributes('data-disabled')).toBe('')
  })

  it('未传 disabled 时按钮级 disabled=true 生效', () => {
    const wrapper = mountGroup({
      actions: [{ disabled: true, id: 'delete', text: '删除' }],
    })

    expect(wrapper.find('button').attributes('data-disabled')).toBe('')
  })

  it('loading=true 强制所有按钮进入 loading，包括按钮级 loading=false', () => {
    const wrapper = mountGroup({
      actions: [{ id: 'refresh', loading: false, text: '刷新' }],
      loading: true,
    })

    expect(wrapper.find('button').attributes('data-loading')).toBe('')
  })

  it('loading=false 不覆盖按钮级 loading=true', () => {
    const wrapper = mountGroup({
      actions: [{ id: 'refresh', loading: true, text: '刷新' }],
      loading: false,
    })

    expect(wrapper.find('button').attributes('data-loading')).toBe('')
  })

  it('组级 size 透传给每个按钮', () => {
    const wrapper = mountGroup({
      actions: [{ id: 'save', text: '保存' }],
      size: 'small',
    })

    expect(wrapper.find('button').attributes('data-size')).toBe('small')
  })
})

describe('事件模型', () => {
  it('propagates async action failures to Vue and stops the group click', async () => {
    const failure = new Error('Action failed')
    const errorHandler = vi.fn()
    const wrapper = mount(ButtonGroup, {
      global: {
        config: { errorHandler },
        stubs: { TButton: TButtonStub, TDropdown: TDropdownStub },
      },
      props: {
        actions: [
          {
            id: 'save',
            onClick: async () => {
              throw failure
            },
            text: 'Save',
          },
        ],
      },
    })
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(errorHandler.mock.calls[0]?.[0]).toBe(failure)
    expect(wrapper.emitted('click')).toBeUndefined()
    wrapper.unmount()
  })
  it('普通按钮点击触发 action.onClick 并冒泡为携带 id 的组级 click', async () => {
    const onSaveClick = vi.fn()
    const wrapper = mountGroup({
      actions: [{ id: 'save', onClick: onSaveClick, text: '保存' }],
    })

    await wrapper.find('button').trigger('click')

    expect(onSaveClick).toHaveBeenCalledTimes(1)

    const clickEvents =
      wrapper.emitted<[{ e: MouseEvent; id: string }]>('click')

    expect(clickEvents).toHaveLength(1)

    const clickPayload = clickEvents?.[0]?.[0]

    expect(clickPayload).toEqual({ e: expect.anything(), id: 'save' })
    expect(clickPayload).not.toHaveProperty('value')
  })

  it('dropdown 触发按钮点击冒泡 click 但不携带 value', async () => {
    const onTriggerClick = vi.fn()
    const wrapper = mountGroup({
      actions: [
        {
          dropdown: [{ content: '导出', value: 'export' }],
          id: 'more',
          onClick: onTriggerClick,
          text: '更多',
        },
      ],
    })

    // 触发按钮：排除 Dropdown 桩渲染的菜单项按钮
    await wrapper.find('button:not(.dropdown-option-stub)').trigger('click')

    expect(onTriggerClick).toHaveBeenCalledTimes(1)

    const clickEvents =
      wrapper.emitted<[{ e: MouseEvent; id: string }]>('click')

    const clickPayload = clickEvents?.[0]?.[0]

    expect(clickPayload).toEqual({ e: expect.anything(), id: 'more' })
    expect(clickPayload).not.toHaveProperty('value')
  })

  it('dropdown 菜单项点击冒泡为携带 id 与 value 的组级 click，并触发菜单项自身 onClick', async () => {
    const onExportClick = vi.fn()
    const wrapper = mountGroup({
      actions: [
        {
          dropdown: [
            { content: '导出', onClick: onExportClick, value: 'export' },
          ],
          id: 'more',
          text: '更多',
        },
      ],
    })

    await wrapper.find('.dropdown-option-stub').trigger('click')

    expect(onExportClick).toHaveBeenCalledTimes(1)

    const clickEvents = wrapper.emitted<
      [
        {
          e: MouseEvent
          id: string
          value?: unknown
        },
      ]
    >('click')

    expect(clickEvents).toHaveLength(1)

    const clickPayload = clickEvents?.[0]?.[0]

    expect(clickPayload).toEqual({
      e: expect.anything(),
      id: 'more',
      value: 'export',
    })
  })

  it('对象形式 dropdown 保留使用方的 onClick，且菜单项点击仍冒泡', async () => {
    const onDropdownClick = vi.fn()
    const wrapper = mountGroup({
      actions: [
        {
          dropdown: {
            onClick: onDropdownClick,
            options: [{ content: '导出', value: 'export' }],
          },
          id: 'more',
          text: '更多',
        },
      ],
    })

    await wrapper.find('.dropdown-option-stub').trigger('click')

    expect(onDropdownClick).toHaveBeenCalledTimes(1)

    const clickEvents =
      wrapper.emitted<[{ id: string; value?: unknown }]>('click')

    const clickPayload = clickEvents?.[0]?.[0]

    expect(clickPayload).toEqual({
      e: expect.anything(),
      id: 'more',
      value: 'export',
    })
  })
})

describe('渲染规则', () => {
  it('visible=false 的按钮不渲染', () => {
    const wrapper = mountGroup({
      actions: [
        { id: 'hidden', text: '隐藏', visible: false },
        { id: 'shown', text: '显示' },
      ],
    })

    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.find('button').attributes('id')).toBe('shown')
  })

  it('默认 flex-wrap 允许换行（弹窗页脚场景）', () => {
    const wrapper = mountGroup({
      actions: [{ id: 'save', text: '保存' }],
    })

    expect(wrapper.find('.ps-button-group').classes()).toContain('flex-wrap')
  })

  it('wrap=false 单行不换行（工具条场景）', () => {
    const wrapper = mountGroup({
      actions: [{ id: 'save', text: '保存' }],
      wrap: false,
    })

    const classes = wrapper.find('.ps-button-group').classes()

    expect(classes).toContain('flex-nowrap')
    expect(classes).not.toContain('flex-wrap')
  })

  it('text 为空字符串时回退到 slots', () => {
    const wrapper = mountGroup({
      actions: [
        {
          id: 'rich',
          slots: { default: () => [h('em', '富内容')] },
          text: '',
        },
      ],
    })

    expect(wrapper.find('button').find('em').text()).toBe('富内容')
  })

  it('text 优先于 slots 默认插槽', () => {
    const wrapper = mountGroup({
      actions: [
        {
          id: 'rich',
          slots: { default: () => [h('em', '富内容')] },
          text: '文案',
        },
      ],
    })

    expect(wrapper.find('button').text()).toBe('文案')
    expect(wrapper.find('button').find('em').exists()).toBe(false)
  })

  it('数字 id 字符串化后透传为 DOM id', () => {
    const wrapper = mountGroup({
      actions: [{ id: 101, text: '操作' }],
    })

    expect(wrapper.find('button').attributes('id')).toBe('101')
  })

  it('容器带 role=group，gap 按栅格折算为 rem 间距', () => {
    const wrapper = mountGroup({
      actions: [{ id: 'save', text: '保存' }],
    })
    const container = wrapper.find('.ps-button-group')

    expect(container.attributes('role')).toBe('group')
    expect(container.attributes('style')).toContain('0.5rem')

    const wideWrapper = mountGroup({
      actions: [{ id: 'save', text: '保存' }],
      gap: 4,
    })

    expect(wideWrapper.find('.ps-button-group').attributes('style')).toContain(
      '1rem',
    )
  })
})

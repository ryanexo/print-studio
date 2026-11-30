// @vitest-environment jsdom
import { config, flushPromises, mount } from '@vue/test-utils'
import { Dialog } from 'tdesign-vue-next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, reactive } from 'vue'

import type { BaseDialogProps } from '../types'

import { ZIndexKey } from '../../../composables/use-z-index'
import { createZIndexState, ZIndexManager } from '../../../core/z-index'
import { BaseDialog } from '../index'

const disposers: (() => void)[] = []

beforeEach(() => {
  config.global.provide = {
    ...config.global.provide,
    [ZIndexKey]: new ZIndexManager(reactive(createZIndexState())),
  }
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 100, 24),
  ] as unknown as DOMRectList)
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

async function mountDialog(props: Partial<BaseDialogProps> = {}) {
  const wrapper = mount(BaseDialog, {
    attachTo: document.body,
    props: { title: 'Settings', visible: true, ...props },
    slots: {
      default: () => [
        h('input', { autofocus: true }),
        h('button', { class: 'content-action' }, 'Action'),
      ],
    },
  })
  disposers.push(() => wrapper.unmount())
  await flushPromises()
  return wrapper
}

describe('BaseDialog', () => {
  it('cannot be closed by close requests or Escape when not closable', async () => {
    const wrapper = await mountDialog({
      closable: false,
      closeOnOverlayClick: true,
    })
    expect(
      document.querySelector('[data-component="base-dialog__close"]'),
    ).toBeNull()
    wrapper.findComponent(Dialog).vm.$emit('close', { trigger: 'overlay' })
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Escape',
        key: 'Escape',
      }),
    )
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.emitted('update:visible')).toBeUndefined()
    expect(wrapper.findComponent(Dialog).props('visible')).toBe(true)
  })

  it('closes only the top dialog that permits a forwarded Escape', async () => {
    const first = await mountDialog()
    const top = await mountDialog({ closeOnEscKeydown: false })
    const event = new KeyboardEvent('keydown', {
      cancelable: true,
      key: 'Escape',
    })
    first.vm.closeFromKeyboard(event)
    top.vm.closeFromKeyboard(event)
    await flushPromises()

    expect(event.defaultPrevented).toBe(false)
    expect(first.emitted('close')).toBeUndefined()
    expect(top.emitted('close')).toBeUndefined()

    await top.setProps({ closeOnEscKeydown: true })
    top.vm.closeFromKeyboard(event)
    await flushPromises()

    expect(event.defaultPrevented).toBe(true)
    expect(top.emitted('close')).toEqual([[{ e: event, trigger: 'esc' }]])
  })

  it('adds icons to the default footer buttons', async () => {
    await mountDialog()
    expect(document.querySelector('[data-dialog-host]')).not.toBeNull()
    expect(
      document.querySelector('[data-dialog-action="confirm"]'),
    ).not.toBeNull()
    expect(
      document.querySelector('[data-dialog-action="cancel"]'),
    ).not.toBeNull()
    expect(document.querySelector('.t-dialog__confirm svg')).not.toBeNull()
    expect(document.querySelector('.t-dialog__cancel svg')).not.toBeNull()
  })

  it('prevents mask mousedown without blocking the dialog panel', async () => {
    await mountDialog()
    const host = document.querySelector<HTMLElement>('[data-dialog-host]')
    const panel = document.querySelector<HTMLElement>('[data-dialog-panel]')
    expect(host).not.toBeNull()
    expect(panel).not.toBeNull()
    const maskEvent = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    })
    const panelEvent = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    })
    host?.dispatchEvent(maskEvent)
    panel?.dispatchEvent(panelEvent)
    expect(maskEvent.defaultPrevented).toBe(true)
    expect(panelEvent.defaultPrevented).toBe(false)
  })

  it('adds icons while preserving custom footer labels and button props', async () => {
    await mountDialog({
      cancelBtn: 'Back',
      confirmBtn: { content: 'Delete', theme: 'danger' },
    })
    const confirm = document.querySelector('.t-dialog__confirm')
    const cancel = document.querySelector('.t-dialog__cancel')
    expect(confirm?.textContent).toContain('Delete')
    expect(confirm?.classList.contains('t-button--theme-danger')).toBe(true)
    expect(confirm?.querySelector('svg')).not.toBeNull()
    expect(cancel?.textContent).toContain('Back')
    expect(cancel?.querySelector('svg')).not.toBeNull()
  })

  it('preserves explicit icons and hidden footer buttons', async () => {
    await mountDialog({
      cancelBtn: null,
      confirmBtn: {
        content: 'Save',
        icon: () => h('svg', { 'data-testid': 'custom-confirm-icon' }),
      },
    })
    expect(document.querySelector('.t-dialog__cancel')).toBeNull()
    expect(
      document.querySelector('[data-testid="custom-confirm-icon"]'),
    ).not.toBeNull()
  })

  it('locks scrolling for an initially visible dialog', async () => {
    await mountDialog()
    expect(
      document.body.querySelector('style[data-id^="td_dialog"]'),
    ).not.toBeNull()
  })

  it('opens lazily with consistent defaults and locks scrolling even when initially visible', async () => {
    const wrapper = await mountDialog({ visible: false })
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    await wrapper.setProps({ visible: true })
    await flushPromises()

    const dialog = wrapper.findComponent(Dialog)
    expect(dialog.props()).toMatchObject({
      closeOnEscKeydown: false,
      closeOnOverlayClick: false,
      confirmOnEnter: false,
      destroyOnClose: true,
      placement: 'center',
      preventScrollThrough: true,
      visible: true,
      zIndex: 2001,
    })
    expect(
      document.body.querySelector('style[data-id^="td_dialog"]'),
    ).not.toBeNull()
    expect(
      document.querySelector('[role="dialog"]')?.getAttribute('aria-label'),
    ).toBe('Settings')
    expect(document.activeElement?.tagName).toBe('INPUT')
  })

  it('requests controlled closure once, preserving the native close source', async () => {
    const wrapper = await mountDialog()
    const button =
      document.querySelector<HTMLButtonElement>('[aria-label="关闭"]')
    button?.click()
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.emitted('close')?.[0]?.[0]).toMatchObject({
      trigger: 'close-btn',
    })
    expect(wrapper.emitted('update:visible')).toEqual([[false]])
  })

  it('does not auto-close on confirm, allowing validation and async work', async () => {
    const wrapper = await mountDialog({ confirmLoading: true })
    expect(wrapper.findComponent(Dialog).props('confirmLoading')).toBe(true)
    await wrapper.setProps({ confirmLoading: false })
    document.querySelector<HTMLButtonElement>('.t-dialog__confirm')?.click()
    await flushPromises()

    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.emitted('update:visible')).toBeUndefined()
  })

  it('lets the close guard retain visibility and content for both close button and Escape', async () => {
    const beforeClose = vi.fn(() => false)
    const wrapper = await mountDialog({ beforeClose })
    const input = document.querySelector<HTMLInputElement>('input')
    if (!input) {
      throw new Error('Missing dialog input')
    }
    input.value = 'Unsaved draft'
    document.querySelector<HTMLButtonElement>('[aria-label="关闭"]')?.click()
    await flushPromises()
    expect(beforeClose).toHaveBeenLastCalledWith(
      expect.objectContaining({ trigger: 'close-btn' }),
    )
    expect(wrapper.findComponent(Dialog).props('visible')).toBe(true)
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(document.querySelector('input')).toBe(input)
    expect(input.value).toBe('Unsaved draft')

    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Escape',
        key: 'Escape',
      }),
    )
    await flushPromises()
    expect(beforeClose).toHaveBeenLastCalledWith(
      expect.objectContaining({ trigger: 'esc' }),
    )
    expect(wrapper.findComponent(Dialog).props('visible')).toBe(true)

    beforeClose.mockReturnValue(true)
    document.querySelector<HTMLButtonElement>('[aria-label="关闭"]')?.click()
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.emitted('update:visible')).toEqual([[false]])
  })

  it('handles Enter once and ignores composition, multiline input and loading', async () => {
    const wrapper = await mountDialog({ confirmOnEnter: true })
    const input = document.querySelector('input')
    function pressEnter(options: KeyboardEventInit = {}, target = input) {
      target?.dispatchEvent(
        new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          code: 'Enter',
          key: 'Enter',
          ...options,
        }),
      )
    }

    pressEnter({ isComposing: true })
    expect(wrapper.emitted('confirm')).toBeUndefined()
    pressEnter()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    await wrapper.setProps({ confirmLoading: true })
    pressEnter()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    await wrapper.setProps({ confirmLoading: false })
    const textarea = document.createElement('textarea')
    document
      .querySelector('[data-component="base-dialog__content"]')
      ?.append(textarea)
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Enter',
        key: 'Enter',
      }),
    )
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    await wrapper.setProps({ confirmOnEnter: false })
    pressEnter()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('does not close or leak Escape when closing by keyboard is disabled', async () => {
    const wrapper = await mountDialog({ closeOnEscKeydown: false })
    const onEscape = vi.fn()
    window.addEventListener('keydown', onEscape)
    disposers.push(() => window.removeEventListener('keydown', onEscape))
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Escape',
        key: 'Escape',
      }),
    )
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(onEscape).not.toHaveBeenCalled()
  })

  it('preserves content when destroyOnClose is disabled and restores focus on reopening', async () => {
    const wrapper = await mountDialog({ destroyOnClose: false })
    const input = document.querySelector<HTMLInputElement>('input')
    if (!input) {
      throw new Error('Missing dialog input')
    }
    input.value = 'Draft'

    await wrapper.setProps({ visible: false })
    await flushPromises()
    await wrapper.setProps({ visible: true })
    await flushPromises()

    expect(document.querySelector('input')).toBe(input)
    expect(input.value).toBe('Draft')
    expect(document.activeElement).toBe(input)
  })

  it('traps Tab, isolates designer shortcuts, and restores focus on close', async () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    trigger.focus()
    const wrapper = await mountDialog()
    const first =
      document.querySelector<HTMLButtonElement>('[aria-label="关闭"]')
    const last = document.querySelector<HTMLButtonElement>('.t-dialog__confirm')
    last?.focus()
    last?.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Tab',
      }),
    )
    expect(document.activeElement).toBe(first)
    first?.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Tab',
        shiftKey: true,
      }),
    )
    expect(document.activeElement).toBe(last)

    const onKeydown = vi.fn()
    window.addEventListener('keydown', onKeydown)
    disposers.push(() => window.removeEventListener('keydown', onKeydown))
    last?.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Delete' }),
    )
    expect(onKeydown).not.toHaveBeenCalled()

    await wrapper.setProps({ visible: false })
    await flushPromises()
    expect(document.activeElement).toBe(trigger)
  })

  it('only closes the top dialog on Escape and restores the parent focus on unmount', async () => {
    const parent = await mountDialog()
    const parentAction =
      document.querySelector<HTMLButtonElement>('.content-action')
    parentAction?.focus()
    const child = await mountDialog({ title: 'Nested' })
    expect(child.findComponent(Dialog).props('zIndex')).toBeGreaterThan(
      parent.findComponent(Dialog).props('zIndex') ?? 0,
    )

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Escape',
        key: 'Escape',
      }),
    )
    await flushPromises()
    expect(child.emitted('close')?.[0]?.[0]).toMatchObject({ trigger: 'esc' })
    expect(parent.emitted('close')).toBeUndefined()

    child.unmount()
    disposers.pop()
    expect(document.activeElement).toBe(parentAction)
    parentAction?.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Escape',
        key: 'Escape',
      }),
    )
    await flushPromises()
    expect(parent.emitted('close')?.[0]?.[0]).toMatchObject({ trigger: 'esc' })
  })

  it('supports custom header actions, footer, sizing and flush content', async () => {
    const wrapper = mount(BaseDialog, {
      attachTo: document.body,
      props: {
        bodyPadding: false,
        height: 500,
        title: 'Custom',
        visible: true,
        width: 720,
      },
      slots: {
        default: 'Body',
        footer: '<button>Save</button>',
        header: '<strong>Custom title</strong>',
        'header-actions': '<button>Print</button>',
      },
    })
    disposers.push(() => wrapper.unmount())
    await flushPromises()

    expect(
      document.querySelector(
        '[data-component="base-dialog-host"][data-flush="true"]',
      ),
    ).not.toBeNull()
    expect(
      document.querySelector('[data-dialog-panel]')?.getAttribute('style'),
    ).toContain('height: 500px')
    expect(
      document.querySelector('[data-component="base-dialog__heading"]')
        ?.textContent,
    ).toBe('Custom title')
    expect(
      document.querySelector('[data-component="base-dialog__header-actions"]')
        ?.textContent,
    ).toBe('Print')
    expect(document.querySelector('.t-dialog__footer')?.textContent).toBe(
      'Save',
    )
    expect(
      document.querySelector('[data-dialog-footer] button')?.textContent,
    ).toBe('Save')
    expect(document.querySelector('.t-dialog__confirm')).toBeNull()
  })
})

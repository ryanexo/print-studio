// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

import {
  SettingsLoadState,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from '../renderer/ui'

describe('settings UI', () => {
  it('composes heading actions, bordered content and custom controls', () => {
    const host = document.createElement('div')
    const app = createApp({
      render: () => [
        h(
          SettingsSection,
          { title: '设置区块' },
          {
            actions: () => h('button', '标题操作'),
            default: () =>
              h(
                SettingsRow,
                { hint: '选择主题', label: '主题' },
                {
                  default: ({
                    detailId,
                    labelId,
                  }: {
                    detailId?: string
                    labelId: string
                  }) =>
                    h('select', {
                      'aria-describedby': detailId,
                      'aria-labelledby': labelId,
                    }),
                },
              ),
          },
        ),
        h(SettingsSection, { divided: false, title: '其他' }, () =>
          h('p', '正文'),
        ),
      ],
    })
    app.mount(host)
    try {
      const [section, customSection] = host.querySelectorAll(
        '[data-component="settings-section"]',
      )
      const rows = section.querySelector(
        '[data-component="settings-card-rows"]',
      )
      const select = section.querySelector('select')
      expect(section.getAttribute('aria-labelledby')).toBe(
        section.querySelector('h2')?.id,
      )
      expect(section.querySelector('button')?.textContent).toBe('标题操作')
      expect(rows?.contains(section.querySelector('button'))).toBe(false)
      expect(rows?.classList.contains('divide-y')).toBe(true)
      expect(rows?.querySelector('span')?.id).toBe(
        select?.getAttribute('aria-labelledby'),
      )
      expect(rows?.querySelector('p')?.id).toBe(
        select?.getAttribute('aria-describedby'),
      )
      expect(customSection.querySelector('.divide-y')).toBeNull()
      expect(customSection.textContent).toContain('正文')
    } finally {
      app.unmount()
    }
  })

  it('shows loading or retry only when settings are unavailable', async () => {
    const host = document.createElement('div')
    const state = reactive({ loading: true, ready: false })
    const retry = vi.fn()
    const app = createApp({
      render: () =>
        h(SettingsLoadState, { ...state, onRetry: retry }, () =>
          h('p', '正文'),
        ),
    })
    app.mount(host)
    try {
      expect(host.querySelector('[role="status"]')).not.toBeNull()
      expect(host.querySelector('button')).toBeNull()
      state.loading = false
      await nextTick()
      host.querySelector('button')?.click()
      expect(retry).toHaveBeenCalledOnce()
      state.ready = true
      state.loading = true
      await nextTick()
      expect(host.textContent).toBe('正文')
      expect(host.querySelector('[role="status"], button')).toBeNull()
    } finally {
      app.unmount()
    }
  })

  it('labels keyboard-operated switches and leaves the value with the caller', async () => {
    const host = document.createElement('div')
    const state = reactive({ disabled: false })
    const change = vi.fn()
    const app = createApp({
      render: () =>
        h(SettingsSwitch, {
          ...state,
          hint: '说明',
          label: '启用',
          onChange: change,
          value: false,
        }),
    })
    app.mount(host)
    try {
      const toggle = host.querySelector('[role="switch"]')
      if (!toggle) {
        throw new Error('Expected a switch control')
      }
      expect(toggle.getAttribute('aria-labelledby')).toBe(
        host.querySelector('span[id]')?.id,
      )
      expect(toggle.getAttribute('aria-describedby')).toBe(
        host.querySelector('p')?.id,
      )
      toggle.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }),
      )
      expect(change).toHaveBeenCalledExactlyOnceWith(true)
      expect(toggle.getAttribute('aria-checked')).toBe('false')
      state.disabled = true
      await nextTick()
      toggle.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }),
      )
      expect(change).toHaveBeenCalledOnce()
    } finally {
      app.unmount()
    }
  })
})

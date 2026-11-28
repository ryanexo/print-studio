// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

import {
  SettingsItem,
  SettingsLoadState,
  SettingsSection,
} from '../renderer/components'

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
                SettingsItem,
                { description: '选择主题', label: '主题' },
                {
                  default: ({
                    descriptionIds,
                    labelId,
                  }: {
                    descriptionIds?: string
                    labelId: string
                  }) =>
                    h('select', {
                      'aria-describedby': descriptionIds,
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
        '[data-component="settings-card-content"]',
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

  it('inherits section layout, allows local overrides and describes field errors', async () => {
    const host = document.createElement('div')
    const state = reactive<{ error?: string; layout: 'inline' | 'stacked' }>({
      layout: 'stacked',
    })
    const app = createApp({
      render: () =>
        h(SettingsSection, { layout: state.layout, title: '设置' }, () => [
          h(
            SettingsItem,
            { description: '说明', error: state.error, label: '地址' },
            {
              default: ({
                descriptionIds,
                labelId,
              }: {
                descriptionIds?: string
                labelId: string
              }) => [
                h('input', {
                  'aria-describedby': descriptionIds,
                  'aria-labelledby': labelId,
                }),
                h('button', '选择'),
              ],
            },
          ),
          h(SettingsItem, { label: '状态', layout: 'inline' }, () =>
            h('output', '运行中'),
          ),
        ]),
    })
    app.mount(host)
    try {
      const [field, status] = host.querySelectorAll(
        '[data-component="settings-item"]',
      )
      const input = field.querySelector('input')
      expect(field.getAttribute('data-layout')).toBe('stacked')
      expect(status.getAttribute('data-layout')).toBe('inline')
      expect(field.querySelector('button')?.textContent).toBe('选择')
      expect(status.querySelector('output')?.textContent).toBe('运行中')
      expect(input?.getAttribute('aria-describedby')).toBe(
        field.querySelector('p')?.id,
      )
      state.error = '地址无效'
      state.layout = 'inline'
      await nextTick()
      expect(field.getAttribute('data-layout')).toBe('inline')
      expect(field.querySelector('input')).toBe(input)
      expect(input?.getAttribute('aria-describedby')).toBe(
        field.querySelector('p')?.id,
      )
      expect(field.querySelector('p')?.textContent).toBe('地址无效')
    } finally {
      app.unmount()
    }
  })
})

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

import NoticeDialog from '../renderer/dialogs/notice-dialog.vue'
import PromptDialog from '../renderer/dialogs/prompt-dialog.vue'
import { desktopI18n } from '../renderer/locales/runtime'

describe('desktop dialog controls', () => {
  afterEach(() => document.body.replaceChildren())

  it('forwards confirm and cancel actions', async () => {
    const confirm = vi.fn()
    const close = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const app = createApp({
      render: () =>
        h(NoticeDialog, {
          cancelLabel: '取消',
          message: '内容',
          onClose: close,
          onConfirm: confirm,
          title: '标题',
        }),
    })
    app.use(desktopI18n).mount(container)
    container.querySelector<HTMLButtonElement>('#dialog-confirm')?.click()
    container.querySelector<HTMLButtonElement>('#dialog-cancel')?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    container
      .querySelector<HTMLButtonElement>('[aria-label="关闭窗口"]')
      ?.click()
    expect(close).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  it('preserves an empty confirmed prompt value', async () => {
    const confirm = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const app = createApp({
      render: () => h(PromptDialog, { onConfirm: confirm, title: '输入' }),
    })
    app.use(desktopI18n).mount(container)
    container.querySelector<HTMLButtonElement>('#dialog-confirm')?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledWith('')
    app.unmount()
  })

  it('confirms the text entered through the shared form', async () => {
    const confirm = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const app = createApp({
      render: () => h(PromptDialog, { onConfirm: confirm, title: '输入' }),
    })
    app.use(desktopI18n).mount(container)
    const input = container.querySelector<HTMLInputElement>('input')
    if (!input) {
      throw new Error('Prompt input is missing')
    }
    input.value = '测试内容'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    container.querySelector<HTMLButtonElement>('#dialog-confirm')?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledWith('测试内容')
    app.unmount()
  })
})

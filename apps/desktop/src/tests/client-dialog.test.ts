// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

import { createDialogManager } from '../renderer/dialogs/dialog-manager'
import ListenerDialog from '../renderer/dialogs/listener-dialog.vue'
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
    await nextTick()
    document.querySelector<HTMLButtonElement>('#dialog-confirm')?.click()
    document.querySelector<HTMLButtonElement>('#dialog-cancel')?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
    expect(close).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  it('reports invalid listener fields and restores their original values', async () => {
    const confirm = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const app = createApp({
      render: () =>
        h(ListenerDialog, {
          address: { host: '127.0.0.1', port: 17890 },
          onConfirm: confirm,
        }),
    })
    app.use(desktopI18n).mount(container)
    try {
      await nextTick()
      const [host, port] = document.querySelectorAll<HTMLInputElement>(
        '[role="dialog"] input',
      )
      const button =
        document.querySelector<HTMLButtonElement>('#dialog-confirm')
      for (const [input, value] of [
        [host, '中文'],
        [port, '12e3'],
      ] as const) {
        input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await nextTick()
      host.dispatchEvent(new FocusEvent('blur'))
      port.dispatchEvent(new FocusEvent('blur'))
      await vi.waitFor(() =>
        expect(
          document.querySelector('.t-message.t-is-error:last-child')
            ?.textContent,
        ).toContain('端口必须是 1–65535 之间的整数'),
      )
      expect(confirm).not.toHaveBeenCalled()
      expect(host.value).toBe('127.0.0.1')
      expect(port.value).toBe('17890')
      expect(
        document.querySelector('[role="dialog"]')?.textContent,
      ).not.toContain('端口必须是 1–65535 之间的整数')
      for (const [input, value] of [
        [host, '::1'],
        [port, '17891'],
      ] as const) {
        input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await nextTick()
      button?.click()
      await vi.waitFor(() =>
        expect(confirm).toHaveBeenCalledWith({ host: '::1', port: 17891 }),
      )
    } finally {
      app.unmount()
    }
  })

  it('preserves an empty confirmed prompt value', async () => {
    const confirm = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const app = createApp({
      render: () => h(PromptDialog, { onConfirm: confirm, title: '输入' }),
    })
    app.use(desktopI18n).mount(container)
    await nextTick()
    document.querySelector<HTMLButtonElement>('#dialog-confirm')?.click()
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
    await nextTick()
    const input = document.querySelector<HTMLInputElement>(
      '[role="dialog"] input',
    )
    if (!input) {
      throw new Error('Prompt input is missing')
    }
    input.value = '测试内容'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    document.querySelector<HTMLButtonElement>('#dialog-confirm')?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledWith('测试内容')
    app.unmount()
  })
})

describe('desktop dialog queue', () => {
  it('shows dialogs in order and ignores results for other requests', async () => {
    const dialog = createDialogManager()
    const first = dialog.open({
      id: 'first',
      kind: 'notice',
      message: '',
      title: 'First',
    })
    const second = dialog.prompt({ title: 'Second' })
    dialog.complete('other', true)
    expect(dialog.request.value?.id).toBe('first')

    dialog.complete('first', true)
    await expect(first).resolves.toBe(true)
    expect(dialog.request.value?.kind).toBe('prompt')
    const activeRequest = dialog.request.value
    if (!activeRequest) {
      throw new Error('Second dialog is missing')
    }
    dialog.complete(activeRequest.id, '')
    await expect(second).resolves.toBe('')
    expect(dialog.request.value).toBeUndefined()
  })

  it('withdraws queued requests and cancels active requests when hidden', async () => {
    const dialog = createDialogManager()
    const confirmation = dialog.confirm({ message: '', title: 'Confirm' })
    const request = {
      id: 'queued',
      kind: 'notice',
      message: '',
      title: 'Queued',
    } as const
    const queued = dialog.open(request)
    await expect(dialog.open(request)).rejects.toThrow('Duplicate dialog ID')
    dialog.dismiss('queued')
    await expect(queued).resolves.toBeNull()

    const prompt = dialog.prompt({ title: 'Prompt' })
    dialog.cancelAll()
    await expect(confirmation).resolves.toBe(false)
    await expect(prompt).resolves.toBeNull()
    expect(dialog.request.value).toBeUndefined()
  })
})

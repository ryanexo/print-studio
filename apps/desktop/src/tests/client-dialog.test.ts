// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

import type { PairingApproval } from '../shared/contracts'

import DialogApp from '../renderer/dialogs/dialog-app.vue'
import { createDialogManager } from '../renderer/dialogs/dialog-manager'
import ListenerDialog from '../renderer/dialogs/listener-dialog.vue'
import NoticeDialog from '../renderer/dialogs/notice-dialog.vue'
import PromptDialog from '../renderer/dialogs/prompt-dialog.vue'
import { desktopI18n } from '../renderer/locales/runtime'

vi.mock('../renderer/dialogs/pairing-approval-dialog.vue', () => {
  return {
    default: {
      props: ['request'],
      setup(props: { request: PairingApproval }) {
        return () => {
          if (props.request.account === 'render error') {
            throw new Error('Dialog render failed')
          }
          return null
        }
      },
    },
  }
})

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
    document
      .querySelector<HTMLButtonElement>('[data-action-id="dialog-confirm"]')
      ?.click()
    document
      .querySelector<HTMLButtonElement>('[data-action-id="dialog-cancel"]')
      ?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
    expect(close).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  it('retains invalid listener drafts and focuses the first invalid field on submit', async () => {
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
      const button = document.querySelector<HTMLButtonElement>(
        '[data-action-id="dialog-confirm"]',
      )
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
      await nextTick()
      expect(host.value).toBe('中文')
      expect(port.value).toBe('12e3')
      for (const input of [host, port]) {
        expect(input.getAttribute('aria-invalid')).toBe('true')
        const errorId = input.getAttribute('aria-describedby') ?? ''
        expect(
          document.getElementById(errorId)?.textContent?.trim(),
        ).toBeTruthy()
      }
      port.focus()
      button?.click()
      await vi.waitFor(() => expect(document.activeElement).toBe(host))
      expect(confirm).not.toHaveBeenCalled()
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
    document
      .querySelector<HTMLButtonElement>('[data-action-id="dialog-confirm"]')
      ?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledWith('')
    app.unmount()
  })

  it('confirms the text entered through the prompt input', async () => {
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
    document
      .querySelector<HTMLButtonElement>('[data-action-id="dialog-confirm"]')
      ?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledWith('测试内容')
    app.unmount()
  })
})

describe('desktop dialog queue', () => {
  it.each([
    ['render error', 'Dialog render failed'],
    ['missing panel', 'Workspace dialog did not mount'],
  ])(
    'cancels an unpresented request (%s) and advances the queue',
    async (account, error) => {
      const dialog = createDialogManager()
      const onFailed = vi.fn()
      const onPresented = vi.fn(dialog.present)
      const workspace = {
        printers: ref([]),
        printersStatus: ref('ready' as const),
        refreshPrinters: vi.fn(async () => []),
        run: vi.fn(async () => {}),
        updateState: ref(undefined),
      }
      const container = document.createElement('div')
      document.body.append(container)
      const app = createApp({
        render: () => {
          const request = dialog.request.value
          return (
            request &&
            h(DialogApp, {
              key: request.id,
              onComplete: dialog.complete,
              onFailed,
              onPresented,
              request,
              workspace,
            })
          )
        },
      })
      app.use(desktopI18n).mount(container)
      try {
        const failed = dialog.open({
          id: 'approval',
          kind: 'pairing',
          request: {
            account,
            id: 'host-request',
            origin: 'https://example.test',
          },
        })
        const next = dialog.open({
          id: 'next',
          kind: 'notice',
          message: '',
          title: 'Next dialog',
        })
        expect(dialog.presented.value).toBe(false)
        await expect(failed).resolves.toBeNull()
        expect(onFailed).toHaveBeenCalledExactlyOnceWith(new Error(error))
        await vi.waitFor(() => expect(dialog.presented.value).toBe(true))
        expect(onPresented).toHaveBeenCalledExactlyOnceWith('next')
        expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1)
        container
          .querySelector<HTMLButtonElement>('[data-action-id="dialog-confirm"]')
          ?.click()
        await expect(next).resolves.toBe(true)
        expect(dialog.presented.value).toBe(false)
        await nextTick()
        expect(container.querySelector('[role="dialog"]')).toBeNull()
      } finally {
        app.unmount()
        container.remove()
      }
    },
  )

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
    dialog.present('other')
    expect(dialog.request.value?.id).toBe('first')
    expect(dialog.presented.value).toBe(false)
    dialog.present('first')
    expect(dialog.presented.value).toBe(true)

    dialog.complete('first', true)
    await expect(first).resolves.toBe(true)
    expect(dialog.request.value?.kind).toBe('prompt')
    expect(dialog.presented.value).toBe(false)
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

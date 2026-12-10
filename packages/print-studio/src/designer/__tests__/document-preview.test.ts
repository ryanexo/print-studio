import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import type { RenderExecutionOptions } from '../../parser'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { installDomainCommands } from '../commands/domain-commands'
import { useDocumentPreview } from '../components/dialogs/use-document-preview'
import { getEditorContext } from '../context/editor-context'
import { useEditorStore } from '../stores/editor-store'

registerBuiltinElements()

const { loadFrame, render } = vi.hoisted(() => {
  return { loadFrame: vi.fn(), render: vi.fn() }
})

vi.mock('../services/document-actions', () => {
  return {
    useDocumentActions() {
      return { renderPreviewHtml: render }
    },
  }
})

// 真实绘制由浏览器测试覆盖；此处只验证生命周期。
vi.mock('../../core/render/render-task', async (original) => {
  const task = await original<typeof import('../../core/render/render-task')>()
  return {
    ...task,
    waitForPreviewPaint: () => Promise.resolve(),
  }
})

vi.mock('../../core/render/frame', () => {
  return {
    loadFrameHtml: loadFrame,
  }
})

let pinia: ReturnType<typeof createPinia>
let disposeCommands: () => void
const wrappers: VueWrapper[] = []

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  disposeCommands = installDomainCommands(getEditorContext())
  useEditorStore().document.create()
  render.mockReset()
  loadFrame.mockReset()
  loadFrame.mockImplementation(
    async (frame: HTMLIFrameElement, html: string) => {
      frame.srcdoc = html
    },
  )
  render.mockResolvedValue({ html: '<p>sample</p>', warnings: [] })
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  disposeCommands()
  disposePinia(pinia)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function mountPreview() {
  let preview!: ReturnType<typeof useDocumentPreview>
  const wrapper = mount(
    defineComponent({
      setup() {
        preview = useDocumentPreview(getEditorContext())
        return () => h('iframe', { ref: preview.frameRef })
      },
    }),
    { attachTo: document.body },
  )
  wrappers.push(wrapper)
  return { preview, wrapper }
}

function pendingRender() {
  let resolve!: (value: { html: string; warnings: string[] }) => void
  const promise = new Promise<{ html: string; warnings: string[] }>(
    (settle) => {
      resolve = settle
    },
  )
  return { promise, resolve }
}

describe('document preview lifecycle', () => {
  it('honors a print command replacement installed before mounting the preview', async () => {
    const ctx = getEditorContext()
    const replacement = vi.fn()
    ctx.commands.register({
      id: 'preview.print',
      run: replacement,
      title: 'Print',
    })
    useEditorStore().ui.openDialog('preview')
    const { preview, wrapper } = mountPreview()
    await flushPromises()
    preview.printFrame()
    expect(replacement).toHaveBeenCalledWith(
      ctx,
      (wrapper.get('iframe').element as HTMLIFrameElement).contentWindow,
    )
  })

  it('keeps progress visible and printing blocked until resources are ready', async () => {
    let complete!: () => void
    loadFrame.mockImplementationOnce((_frame, _html, options) => {
      options.onProgress({ loaded: 1, total: 3 })
      return new Promise<void>((resolve) => {
        complete = resolve
      })
    })
    useEditorStore().ui.openDialog('preview')
    const { preview, wrapper } = mountPreview()
    await flushPromises()
    const target = (wrapper.get('iframe').element as HTMLIFrameElement)
      .contentWindow
    if (!target) {
      throw new Error('Missing preview window')
    }
    const print = vi.spyOn(target, 'print').mockImplementation(() => {})
    vi.spyOn(target, 'focus').mockImplementation(() => {})
    expect(preview.loading.value).toBe(true)
    expect(preview.resourceProgress.value).toEqual({ loaded: 1, total: 3 })
    preview.printFrame()
    expect(print).not.toHaveBeenCalled()
    complete()
    await flushPromises()
    expect(preview.loading.value).toBe(false)
    preview.printFrame()
    expect(print).toHaveBeenCalledOnce()
  })

  it('shows resource warnings while keeping the preview printable', async () => {
    render.mockResolvedValueOnce({
      html: '<p>sample</p>',
      warnings: ['binding warning'],
    })
    loadFrame.mockImplementationOnce(async (_frame, _html, options) => {
      options.onWarning('图片加载失败：broken.png')
    })
    const capture = vi.spyOn(getEditorContext().errors, 'capture')
    useEditorStore().ui.openDialog('preview')
    const { preview, wrapper } = mountPreview()
    await flushPromises()
    expect(preview.loading.value).toBe(false)
    expect(preview.renderError.value).toBeNull()
    expect(preview.warnings.value).toEqual([
      'binding warning',
      '图片加载失败：broken.png',
    ])
    expect(capture).not.toHaveBeenCalled()
    const target = (wrapper.get('iframe').element as HTMLIFrameElement)
      .contentWindow
    if (!target) {
      throw new Error('Missing preview window')
    }
    const print = vi.spyOn(target, 'print').mockImplementation(() => {})
    vi.spyOn(target, 'focus').mockImplementation(() => {})
    preview.printFrame()
    expect(print).toHaveBeenCalledOnce()
  })

  it('updates already-mounted preview warnings without leaking them into a new session', async () => {
    useEditorStore().ui.openDialog('preview')
    const { preview } = mountPreview()
    await flushPromises()
    const first = render.mock.calls[0][1] as RenderExecutionOptions
    first.onWarning?.('Deferred warning')
    first.onWarning?.('Deferred warning')
    expect(preview.warnings.value).toEqual(['Deferred warning'])

    preview.refreshPreview()
    await flushPromises()
    first.onWarning?.('Stale warning')
    expect(preview.warnings.value).toEqual([])
  })

  it('reports fatal frame failures and blocks printing', async () => {
    const failure = new Error('frame unavailable')
    const capture = vi
      .spyOn(getEditorContext().errors, 'capture')
      .mockResolvedValue({ duplicate: false, handled: true })
    loadFrame.mockRejectedValueOnce(failure)
    useEditorStore().ui.openDialog('preview')
    const { preview } = mountPreview()
    await flushPromises()
    expect(preview.loading.value).toBe(false)
    expect(preview.renderError.value).toEqual({ detail: 'frame unavailable' })
    expect(capture).toHaveBeenCalledWith(failure, { source: 'preview.render' })
  })

  it('blocks printing pending or invalid input and supports format and refresh', async () => {
    useEditorStore().ui.openDialog('preview')
    const { preview, wrapper } = mountPreview()
    await flushPromises()
    expect(preview.inputPending.value).toBe(false)
    const frame = wrapper.get('iframe').element as HTMLIFrameElement
    const target = frame.contentWindow
    if (!target) {
      throw new Error('Missing frame window')
    }
    const print = vi.spyOn(target, 'print').mockImplementation(() => {})
    vi.spyOn(target, 'focus').mockImplementation(() => {})
    preview.inputJson.value = '{"amount":7}'
    expect(preview.inputPending.value).toBe(true)
    preview.printFrame()
    expect(print).not.toHaveBeenCalled()
    preview.formatInput()
    expect(preview.inputJson.value).toBe('{\n  "amount": 7\n}')
    preview.refreshPreview()
    await flushPromises()
    expect(render).toHaveBeenLastCalledWith(
      { amount: 7 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    preview.printFrame()
    expect(print).toHaveBeenCalledOnce()
    preview.inputJson.value = '{'
    await vi.advanceTimersByTimeAsync(700)
    preview.printFrame()
    expect(print).toHaveBeenCalledOnce()
  })

  it('renders once on open and debounces valid object input', async () => {
    useEditorStore().ui.openDialog('preview')
    const { preview, wrapper } = mountPreview()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(700)
    expect(render).toHaveBeenCalledTimes(1)
    expect((wrapper.get('iframe').element as HTMLIFrameElement).srcdoc).toBe(
      '<p>sample</p>',
    )

    preview.inputJson.value = '{"amount":1}'
    preview.inputJson.value = '{"amount":2}'
    await vi.advanceTimersByTimeAsync(700)
    expect(render).toHaveBeenCalledTimes(2)
    expect(render).toHaveBeenLastCalledWith(
      { amount: 2 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )

    preview.inputJson.value = '[]'
    await vi.advanceTimersByTimeAsync(700)
    expect(preview.jsonErrorKey.value).toContain('objectRequired')
    preview.inputJson.value = '{'
    await vi.advanceTimersByTimeAsync(700)
    expect(preview.jsonErrorKey.value).toContain('jsonParseFailed')
    expect(preview.jsonErrorDetail.value).not.toBe('')
    expect(render).toHaveBeenCalledTimes(2)
  })

  it.each(['close', 'unmount'] as const)(
    'cancels pending work on %s',
    async (reason) => {
      useEditorStore().ui.openDialog('preview')
      const { preview, wrapper } = mountPreview()
      await flushPromises()
      preview.inputJson.value = '{"amount":3}'
      if (reason === 'close') {
        useEditorStore().ui.closeDialog()
      } else {
        wrapper.unmount()
      }
      await vi.advanceTimersByTimeAsync(700)
      expect(render).toHaveBeenCalledTimes(1)
    },
  )

  it('ignores stale async results and closed-dialog results', async () => {
    const pending = pendingRender()
    render.mockReturnValueOnce(pending.promise)
    useEditorStore().ui.openDialog('preview')
    const { preview, wrapper } = mountPreview()
    preview.inputJson.value = '{"amount":4}'
    await vi.advanceTimersByTimeAsync(700)
    pending.resolve({ html: '<p>stale</p>', warnings: ['stale'] })
    await flushPromises()
    expect((wrapper.get('iframe').element as HTMLIFrameElement).srcdoc).toBe(
      '<p>sample</p>',
    )
    expect(preview.warnings.value).toEqual([])

    const closing = pendingRender()
    render.mockReturnValueOnce(closing.promise)
    preview.inputJson.value = '{"amount":5}'
    await vi.advanceTimersByTimeAsync(700)
    useEditorStore().ui.closeDialog()
    await flushPromises()
    closing.resolve({ html: '<p>closed</p>', warnings: ['closed'] })
    await flushPromises()
    expect((wrapper.get('iframe').element as HTMLIFrameElement).srcdoc).toBe(
      '<p>sample</p>',
    )
    expect(preview.loading.value).toBe(false)
  })

  it('reports rendering failures through the context error runtime', async () => {
    const failure = new Error('render failed')
    const capture = vi
      .spyOn(getEditorContext().errors, 'capture')
      .mockResolvedValue({ duplicate: false, handled: true })
    render.mockRejectedValueOnce(failure)
    useEditorStore().ui.openDialog('preview')
    const { preview } = mountPreview()
    await flushPromises()
    expect(preview.renderError.value).toEqual({ detail: 'render failed' })
    expect(preview.loading.value).toBe(false)
    expect(capture).toHaveBeenCalledWith(failure, { source: 'preview.render' })
  })
})

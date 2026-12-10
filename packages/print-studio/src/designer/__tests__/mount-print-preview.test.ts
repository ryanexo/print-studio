import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import type {
  Designer,
  PreviewDialogOptions,
  PreviewOptions,
} from '../../designer-types'
import type { DesignerFrameProps } from '../frame/view'

import { createDesigner } from '../../create-designer'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { attachPrintPreview } from '../attach-print-preview'
import PrintPreviewDialog from '../components/dialogs/print-preview-dialog.vue'
import { createDocumentPreviewSource } from '../components/dialogs/use-document-preview'
import { usePrintPreview } from '../components/dialogs/use-print-preview'
import { bindEditorView } from '../context/editor-view'
import { getDesignerContext } from '../facade/bindings'

registerBuiltinElements()

const { frames } = vi.hoisted(() => {
  return { frames: [] as DesignerFrameProps[] }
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
    async loadFrameHtml(frame: HTMLIFrameElement, html: string) {
      frame.srcdoc = html
    },
  }
})

vi.mock('../frame/host', () => {
  return {
    createDesignerFrame(container: HTMLElement, props: DesignerFrameProps) {
      frames.push(props)
      const wrapper = mount(
        defineComponent({
          setup() {
            if (!props.preview) {
              throw new Error('Missing preview source')
            }
            const preview = usePrintPreview(props.preview.source, props.preview)
            return () => h('iframe', { ref: preview.frameRef })
          },
        }),
        { attachTo: container },
      )
      return () => wrapper.unmount()
    },
  }
})

const studios: Designer[] = []

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  frames.splice(0)
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function createStudio() {
  const studio = createDesigner({ storage: false })
  studios.push(studio)
  studio.document.create()
  studio.page.active.elements.clear()
  studio.page.active.elements.add({
    props: { text: '{{ customer.name }}' },
    type: 'text',
  })
  return studio
}

function getPreview() {
  const preview = frames.at(-1)?.preview
  if (!preview) {
    throw new Error('Missing mounted preview')
  }
  return preview
}

function mountPreviewDialog(
  source: ReturnType<typeof getPreview>['source'],
  dialog?: PreviewDialogOptions,
) {
  return shallowMount(PrintPreviewDialog, {
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        BaseDialog: {
          name: 'BaseDialog',
          props: [
            'closeOnEscKeydown',
            'closeOnOverlayClick',
            'draggable',
            'height',
            'width',
          ],
          template: '<div><slot name="header-actions" /><slot /></div>',
        },
      },
    },
    props: { dialog, source },
  })
}

describe('standalone print preview extension contracts', () => {
  it('inherits the studio prefix and an active view override', async () => {
    const studio = createDesigner({ classPrefix: 'ps2', storage: false })
    studios.push(studio)
    const context = getDesignerContext(studio)
    const first = await studio.preview({}, { mode: 'designer' })
    expect(frames.at(-1)?.classPrefix).toBe('ps2')
    expect(
      document.querySelector('[data-print-studio-preview]')?.className,
    ).toBe('ps2-print-studio-preview')
    first.close()

    const release = bindEditorView(context, {
      classPrefix: 'ps3',
      dispose() {},
      root: () => undefined,
    })
    try {
      const second = await studio.preview({}, { mode: 'designer' })
      expect(frames.at(-1)?.classPrefix).toBe('ps3')
      expect(
        document.querySelector('[data-print-studio-preview]')?.className,
      ).toBe('ps3-print-studio-preview')
      second.close()
    } finally {
      release()
    }
  })

  it('removes a preview closed by its dialog from the output runtime', async () => {
    const studio = createStudio()
    const handle = await studio.preview({}, { mode: 'designer' })
    const close = vi.spyOn(handle, 'close')
    getPreview().source.close()
    expect(close).toHaveBeenCalledOnce()
    expect(handle.element.isConnected).toBe(false)
    studio.dispose()
    expect(close).toHaveBeenCalledOnce()
  })

  it('accepts designer settings only in designer mode', () => {
    type DesignerSettings = { designer: { themeMode: 'light' } }
    expectTypeOf<
      DesignerSettings & { mode: 'designer' }
    >().toExtend<PreviewOptions>()
    expectTypeOf<
      DesignerSettings & { mode: 'iframe' }
    >().not.toExtend<PreviewOptions>()
    expectTypeOf<DesignerSettings>().not.toExtend<PreviewOptions>()
  })

  it('forwards dialog settings from both preview entry points', async () => {
    const studio = createStudio()
    const dialog = {
      closeOnEscKeydown: false,
      closeOnOverlayClick: true,
      draggable: false,
      height: '80%',
      width: 700,
    }
    const customized = await studio.preview(
      {},
      { designer: { dialog }, mode: 'designer' },
    )
    expect(getPreview().dialog).toEqual(dialog)
    customized.close()

    const onError = vi.fn()
    const dispose = attachPrintPreview({
      container: document.body,
      dialog,
      async load() {
        return '<main>Preview</main>'
      },
      name: 'Read-only preview',
      onClose: vi.fn(),
      onError,
    })
    await vi.dynamicImportSettled()
    const preview = getPreview()
    const defaultWrapper = mountPreviewDialog(preview.source)
    const wrapper = mountPreviewDialog(preview.source, preview.dialog)
    try {
      expect(
        defaultWrapper.getComponent({ name: 'BaseDialog' }).props(),
      ).toMatchObject({
        closeOnEscKeydown: true,
        closeOnOverlayClick: false,
        draggable: true,
        height: '92%',
        width: '94%',
      })
      expect(
        wrapper.getComponent({ name: 'BaseDialog' }).props(),
      ).toMatchObject(dialog)
      await flushPromises()
      expect(
        wrapper.getComponent({ name: 'ButtonGroup' }).props('actions'),
      ).toEqual([])
      expect(
        wrapper.get('[data-designer-preview-frame]').attributes('sandbox'),
      ).toBe('allow-same-origin')
      expect(onError).not.toHaveBeenCalled()
    } finally {
      defaultWrapper.unmount()
      wrapper.unmount()
      dispose()
    }
  })

  it('cancels the preview before its iframe has mounted', async () => {
    const load = vi.fn()
    const onError = vi.fn()
    const dispose = attachPrintPreview({
      container: document.body,
      load,
      name: 'Read-only preview',
      onClose: vi.fn(),
      onError,
    })
    dispose()
    await vi.dynamicImportSettled()
    expect(frames).toHaveLength(0)
    expect(load).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it('cancels unfinished HTML loads when the host disposes the preview', async () => {
    const onError = vi.fn()
    const load = vi.fn((signal: AbortSignal) => {
      return new Promise<string>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        })
      })
    })
    const dispose = attachPrintPreview({
      container: document.body,
      load,
      name: 'Read-only preview',
      onClose: vi.fn(),
      onError,
    })
    await vi.dynamicImportSettled()
    const signal = load.mock.calls[0]?.[0]
    expect(signal?.aborted).toBe(false)
    dispose()
    await flushPromises()
    expect(signal?.aborted).toBe(true)
    expect(onError).not.toHaveBeenCalled()
  })

  it('notifies the host when the HTML loader fails', async () => {
    const error = new Error('HTML unavailable')
    const onError = vi.fn()
    const dispose = attachPrintPreview({
      container: document.body,
      async load() {
        throw error
      },
      name: 'Read-only preview',
      onClose: vi.fn(),
      onError,
    })
    try {
      await vi.dynamicImportSettled()
      await flushPromises()
      expect(onError).toHaveBeenCalledExactlyOnceWith(error, 'preview')
    } finally {
      dispose()
    }
  })

  it.each(['light', 'dark', 'system', undefined] as const)(
    'uses the requested theme or preserves the studio preference (%s)',
    async (themeMode) => {
      const preferenceStorage = { get: () => 'light', set: vi.fn() }
      const studio = createDesigner({
        persistPreferences: true,
        preferenceStorage,
        storage: false,
      })
      studios.push(studio)

      await studio.preview({}, { designer: { themeMode }, mode: 'designer' })

      expect(getPreview().themeMode).toBe(themeMode ?? 'light')
      expect(getDesignerContext(studio).store().ui.themeMode).toBe('light')
      expect(preferenceStorage.set).not.toHaveBeenCalled()
    },
  )

  it.each([undefined, false, true])(
    'controls the print data panel with showPrintData=%s',
    async (showPrintData) => {
      const studio = createStudio()
      const input = { customer: { name: 'Rendered name' } }
      const handle = await studio.preview(input, {
        ...(showPrintData === undefined ? {} : { designer: { showPrintData } }),
        mode: 'designer',
      })
      const wrapper = mountPreviewDialog(getPreview().source)
      try {
        expect(handle.element.srcdoc).toContain('Rendered name')
        const buttons = wrapper.getComponent({ name: 'ButtonGroup' })
        const actionIds = buttons
          .props('actions')
          .map(({ id }: { id: string }) => id)
        expect(actionIds).toEqual(
          showPrintData ? ['toggle-data', 'print'] : ['print'],
        )
        buttons.vm.$emit('click', { id: 'toggle-data' })
        await flushPromises()
        expect(
          wrapper.find('[data-component="preview-dialog__data"]').exists(),
        ).toBe(showPrintData === true)
      } finally {
        wrapper.unmount()
        handle.close()
      }
    },
  )

  it('keeps print data available by default in the editor dialog', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    ctx.store().ui.openDialog('preview')
    const wrapper = mountPreviewDialog(createDocumentPreviewSource(ctx))
    try {
      const buttons = wrapper.getComponent({ name: 'ButtonGroup' })
      expect(buttons.props('actions')).toContainEqual(
        expect.objectContaining({ id: 'toggle-data' }),
      )
      buttons.vm.$emit('click', { id: 'toggle-data' })
      await flushPromises()
      expect(
        wrapper.find('[data-component="preview-dialog__data"]').exists(),
      ).toBe(true)
    } finally {
      wrapper.unmount()
    }
  })

  it('snapshots document and input before loading the preview view', async () => {
    const studio = createStudio()
    const input = { customer: { name: 'Original input' } }
    studio.document.rename('Original document')
    const options: PreviewOptions = { mode: 'designer' }
    const opening = studio.preview(input, options)
    input.customer.name = 'Changed input'
    studio.document.rename('Changed document')
    studio.page.active.elements.clear()

    const handle = await opening
    expect(handle.element.srcdoc).toContain('Original input')
    expect(handle.element.srcdoc).not.toContain('Changed input')
    expect(getPreview().source.name).toBe('Original document')
    expect(studio.document.data.name).toBe('Changed document')
    expect(studio.page.active.elements.list).toHaveLength(0)
  })

  it('renders bound table rows in designer preview', async () => {
    const studio = createStudio()
    studio.page.active.elements.clear()
    studio.dataSource.upsert({
      key: 'items',
      label: 'Items',
      sampleData: [{ amount: 2, name: 'Sample', quantity: 1 }],
      schema: [
        { name: 'name', type: 'string' },
        { name: 'quantity', type: 'number' },
        { name: 'amount', type: 'number' },
      ],
      type: 'array',
    })
    studio.page.active.elements.add({
      bindings: { rows: 'items' },
      props: {
        columns: [
          { bind: 'name', title: '商品' },
          { bind: 'quantity', title: '数量' },
          { bind: 'amount', title: '金额' },
        ],
        rows: [],
      },
      type: 'table',
    })

    const handle = await studio.preview(
      { items: [{ amount: 4, name: 'Real', quantity: 2 }] },
      { mode: 'designer' },
    )

    expect(handle.warnings).toEqual([])
    handle.close()
  })

  it('uses current host command replacements and reports print lifecycle events', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const before = vi.fn()
    const after = vi.fn()
    ctx.events.on('command:before', before)
    ctx.events.on('command:after', after)
    const replacement = vi.fn()
    ctx.commands.register({
      id: 'preview.print',
      run: replacement,
      title: 'Print',
    })
    ctx.store().ui.openDialog('page')
    const dialog = ctx.store().ui.activeDialog
    const plugins = ctx.plugins.list()
    const handle = await studio.preview({}, { mode: 'designer' })
    const target = handle.element.contentWindow
    if (!target) {
      throw new Error('Missing print window')
    }
    getPreview().source.print?.(target)
    expect(replacement).toHaveBeenCalledWith(ctx, target)
    expect(before).toHaveBeenCalledWith({ args: [target], id: 'preview.print' })
    expect(after).toHaveBeenCalledWith({ args: [target], id: 'preview.print' })

    const updated = vi.fn()
    ctx.commands.register({ id: 'preview.print', run: updated, title: 'Print' })
    getPreview().source.print?.(target)
    expect(updated).toHaveBeenCalledWith(ctx, target)
    handle.close()
    expect(ctx.store().ui.activeDialog).toBe(dialog)
    expect(ctx.plugins.list()).toEqual(plugins)
    expect(ctx.commands.get('preview.print')?.run).toBe(updated)
  })

  it('preserves parser replacement and removal for initial rendering and refresh', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    ctx.parsers.unregister('html')
    ctx.parsers.register({
      id: 'html',
      label: 'Custom',
      parse: async () => '<p>Custom parser</p>',
    })
    const handle = await studio.preview({}, { mode: 'designer' })
    expect(handle.element.srcdoc).toBe('<p>Custom parser</p>')
    ctx.parsers.unregister('html')
    await expect(
      getPreview().source.render({}, { signal: new AbortController().signal }),
    ).rejects.toThrow()
    ctx.parsers.register({
      id: 'html',
      label: 'Updated',
      parse: async () => '<p>Updated parser</p>',
    })
    await expect(
      getPreview().source.render({}, { signal: new AbortController().signal }),
    ).resolves.toMatchObject({
      html: '<p>Updated parser</p>',
    })
    handle.close()
    expect(ctx.parsers.get('html')?.label).toBe('Updated')
    ctx.parsers.unregister('html')
    await expect(studio.preview({}, { mode: 'designer' })).rejects.toThrow()
    expect(document.querySelector('[data-print-studio-preview]')).toBeNull()
    expect(ctx.parsers.get('html')).toBeUndefined()
  })

  it('uses the host element registry for subsequent rendering', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const handle = await studio.preview(
      { customer: { name: 'First' } },
      { mode: 'designer' },
    )
    const definition = ctx.elements.get('text')
    if (!definition) {
      throw new Error('Missing text definition')
    }
    ctx.elements.unregister('text')
    ctx.elements.register({
      ...definition,
      toHtml: () => '<p>Replaced element</p>',
    })
    await expect(
      getPreview().source.render({}, { signal: new AbortController().signal }),
    ).resolves.toMatchObject({
      html: expect.stringContaining('Replaced element'),
    })
    handle.close()
  })

  it('captures frame and component errors after the preview is ready', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const capture = vi.spyOn(ctx.errors, 'capture')
    const handle = await studio.preview({}, { mode: 'designer' })
    const error = new Error('Post-ready component failure')
    const frame = frames.at(-1)
    if (!frame) {
      throw new Error('Missing preview frame')
    }
    frame.onError(error)
    expect(capture).toHaveBeenCalledWith(error, { source: 'preview.mount' })
    handle.close()
  })

  it('closes independent sessions on studio disposal without replacing host services', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const services = [
      ctx.commands,
      ctx.events,
      ctx.errors,
      ctx.elements,
      ctx.parsers,
    ]
    const first = await studio.preview({}, { mode: 'designer' })
    const second = await studio.preview({}, { mode: 'designer' })
    first.close()
    expect(second.element.isConnected).toBe(true)
    expect([
      ctx.commands,
      ctx.events,
      ctx.errors,
      ctx.elements,
      ctx.parsers,
    ]).toEqual(services)
    studio.dispose()
    expect(document.querySelector('[data-print-studio-preview]')).toBeNull()
    second.close()
  })
})

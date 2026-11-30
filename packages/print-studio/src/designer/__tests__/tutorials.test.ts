// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'

import type { DesignerEventMap } from '../../core/events'

import { ZIndexKey } from '../../composables/use-z-index'
import { buildSampleInput } from '../../core/data-source'
import { findBindingField } from '../../core/data-source-path'
import { expandDocument } from '../../core/document-expand'
import { createBlankTemplate, createPage } from '../../core/document-model'
import { TypedEventBus } from '../../core/events'
import { registerBuiltinElements } from '../../elements'
import { i18n } from '../../locales/runtime'
import VariableTextField from '../components/variable-text/variable-text-field.vue'
import { EditorContextKey } from '../context/editor-context'
import { createEditorRuntime } from '../context/editor-runtime'
import { bindStoreEvents } from '../events/store-event-bindings'
import { tutorialsPlugin } from '../plugins/tutorials'
import { getTextInput } from '../services/text-input'
import { defineEditorStore } from '../stores/editor-store'
import { builtinTutorials, tutorialSteps } from '../tutorials/builtins'
import {
  findTarget,
  performTutorialOperation,
  resolveTutorialTarget,
} from '../tutorials/playback'
import { buildTutorialOperations } from '../tutorials/screenplay'
import { useTutorialPlayback } from '../tutorials/use-tutorial-playback'

let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  vi.useFakeTimers()
  registerBuiltinElements()
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(() => {
  disposePinia(pinia)
  vi.useRealTimers()
})

function createStore(options: Parameters<typeof defineEditorStore>[0] = {}) {
  return defineEditorStore({
    initialDocument: {
      name: 'Original',
      pages: [createPage()],
      templates: [createBlankTemplate()],
      version: '1.0',
    },
    persistPreferences: false,
    storage: false,
    ...options,
  })()
}

describe('task tutorials', () => {
  it('restores a registered target and stops waiting when cancelled', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    document.body.append(root)
    const button = document.createElement('button')
    button.scrollIntoView = vi.fn()
    vi.spyOn(button, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 20, 20),
    ] as unknown as DOMRectList)
    const ensureMounted = vi.fn(async () => {
      root.append(button)
      return true
    })
    const dispose = ctx.guides.register({
      ensureMounted,
      getElement: () => root.querySelector('button'),
      id: 'test.target',
    })
    const operation = {
      action: 'click' as const,
      body: '',
      id: 'target',
      target: { id: 'test.target' },
      title: 'Target',
    }
    try {
      expect(
        await findTarget(ctx, root, operation, new AbortController().signal),
      ).toBe(button)
      expect(ensureMounted).toHaveBeenCalledOnce()
      dispose()
      let hangingSignal: AbortSignal | undefined
      ctx.guides.register({
        ensureMounted: (context) => {
          hangingSignal = context.signal
          return new Promise(() => {})
        },
        getElement: () => null,
        id: 'test.target',
      })
      const controller = new AbortController()
      const pending = findTarget(ctx, root, operation, controller.signal)
      controller.abort()
      expect(await pending).toBeUndefined()
      expect(hangingSignal?.aborted).toBe(true)
    } finally {
      root.remove()
      ctx.dispose?.()
    }
  })

  it('aborts a guide provider when its recovery times out', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    document.body.append(root)
    let hangingSignal: AbortSignal | undefined
    ctx.guides.register({
      ensureMounted: (context) => {
        hangingSignal = context.signal
        return new Promise(() => {})
      },
      getElement: () => null,
      id: 'test.timeout',
    })
    const operation = {
      action: 'click' as const,
      body: '',
      id: 'target',
      target: { id: 'test.timeout' },
      title: 'Target',
    }

    try {
      const pending = findTarget(
        ctx,
        root,
        operation,
        new AbortController().signal,
        1,
      )
      const failure = expect(pending).rejects.toMatchObject({
        code: 'tutorial.target-unavailable',
      })
      await vi.advanceTimersByTimeAsync(50)
      await failure
      expect(hangingSignal?.aborted).toBe(true)
    } finally {
      root.remove()
      ctx.dispose?.()
    }
  })

  it('seeks using the selected restoration without demonstrating preceding operations', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    const restore = vi.fn(() => {
      ctx.store().document.rename('Restored directly')
    })
    const preceding = vi.fn()
    ctx.commands.register({
      id: 'test.preceding',
      run: preceding,
      title: 'Preceding operation',
    })
    const operations = buildTutorialOperations(builtinTutorials[0]).slice(0, 3)
    operations[0] = {
      ...operations[0],
      action: 'command',
      command: 'test.preceding',
    }
    operations[2] = { ...operations[2], restore }
    let playback: ReturnType<typeof useTutorialPlayback> | undefined
    const wrapper = mount(
      defineComponent({
        setup() {
          playback = useTutorialPlayback(ctx, () => root)
          return () => null
        },
      }),
    )
    const store = ctx.store()
    const original = store.document.getDocument()
    try {
      store.tutorial.open()
      store.tutorial.start('delivery', operations)
      await playback?.seek(2)
      expect(preceding).not.toHaveBeenCalled()
      expect(restore).toHaveBeenCalledOnce()
      expect(store.document.data.name).toBe('Restored directly')
      expect(store.tutorial.current).toBe(2)
      expect(store.tutorial.playing).toBe(false)
      expect(store.tutorial.executing).toBe(false)
      expect(store.tutorial.transition).toBe('idle')
      store.tutorial.finish(false)
      expect(store.document.getDocument()).toEqual(original)
    } finally {
      wrapper.unmount()
      ctx.dispose?.()
    }
  })

  it.each(['pause', 'seek'])(
    'waits for an in-flight command before completing %s and prevents stale playback',
    async (action) => {
      const ctx = createEditorRuntime()
      const root = document.createElement('div')
      root.innerHTML = '<button></button>'
      document.body.append(root)
      const button = root.querySelector('button')
      if (!button) {
        throw new Error('Missing tutorial target')
      }
      button.scrollIntoView = vi.fn()
      const visible = vi
        .spyOn(button, 'getClientRects')
        .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
      const bounds = vi
        .spyOn(button, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, 0, 20, 20))
      let completeCommand: () => void = () => {
        throw new Error('Command has not started')
      }
      const commandCompletion = new Promise<void>((resolve) => {
        completeCommand = resolve
      })
      const command = vi.fn(async () => {
        if (command.mock.calls.length === 1) {
          await commandCompletion
          ctx.store().document.rename('Old command completed')
        }
      })
      ctx.commands.register({
        id: 'test.pendingTutorialCommand',
        run: command,
        title: 'Pending tutorial command',
      })
      const operations = buildTutorialOperations(builtinTutorials[0])
        .slice(0, 3)
        .map((operation, index) => {
          return {
            ...operation,
            action: index === 0 ? ('command' as const) : ('inspect' as const),
            command: index === 0 ? 'test.pendingTutorialCommand' : undefined,
            restore: undefined,
            target: { selector: 'button' },
          }
        })
      const tutorial = ctx.store().tutorial
      let playback: ReturnType<typeof useTutorialPlayback> | undefined
      const wrapper = mount(
        defineComponent({
          setup() {
            playback = useTutorialPlayback(ctx, () => root)
            return () => null
          },
        }),
      )
      const capture = vi.spyOn(ctx.errors, 'capture')
      try {
        tutorial.open()
        tutorial.setInterval(200)
        tutorial.start('delivery', operations)
        await vi.advanceTimersByTimeAsync(600)
        expect(command).toHaveBeenCalledOnce()
        expect(tutorial.executing).toBe(true)
        const seek = vi.spyOn(tutorial, 'seek')
        const pending =
          action === 'seek' ? playback?.seek(2) : playback?.pause()
        expect(tutorial.playing).toBe(false)
        expect(tutorial.transition).toBe(
          action === 'seek' ? 'seeking' : 'stopping',
        )
        expect(tutorial.executing).toBe(true)
        expect(seek).not.toHaveBeenCalled()
        playback?.togglePlaying()
        if (action === 'seek') {
          await playback?.seek(1)
        }
        expect(tutorial.playing).toBe(false)
        expect(tutorial.current).toBe(0)

        completeCommand()
        await vi.advanceTimersByTimeAsync(1500)
        await pending
        expect(tutorial.transition).toBe('idle')
        expect(tutorial.executing).toBe(false)
        expect(tutorial.current).toBe(action === 'seek' ? 2 : 1)
        if (action === 'seek') {
          expect(seek).toHaveBeenCalledOnce()
          expect(ctx.store().document.data.name).not.toBe(
            'Old command completed',
          )
          expect(command).toHaveBeenCalledTimes(2)
        }
        await vi.advanceTimersByTimeAsync(2000)
        expect(tutorial.current).toBe(action === 'seek' ? 2 : 1)
        expect(capture).not.toHaveBeenCalled()
      } finally {
        wrapper.unmount()
        visible.mockRestore()
        bounds.mockRestore()
        root.remove()
        ctx.dispose?.()
      }
    },
  )

  it('starts detailed tutorials automatically and seeks within the original temporary session', () => {
    const store = createStore()
    const original = store.document.getDocument()
    const originalHistory = store.history.canUndo
    const operations = buildTutorialOperations(builtinTutorials[0])
    store.tutorial.open()
    store.tutorial.start('delivery', operations)
    expect(store.tutorial.playing).toBe(true)

    store.element.add('text', { id: 'previous-tutorial-element' })
    store.tutorial.seek(30)
    expect(store.tutorial.current).toBe(30)
    expect(store.tutorial.playing).toBe(false)
    expect(store.element.find('previous-tutorial-element')).toBeNull()

    for (const index of [-1, operations.length, 1.5, Number.NaN]) {
      store.tutorial.seek(index)
      expect(store.tutorial.current).toBe(30)
    }
    store.tutorial.setExecuting(true)
    store.tutorial.seek(0)
    expect(store.tutorial.current).toBe(30)
    store.tutorial.setExecuting(false)
    store.tutorial.seek(0)
    expect(store.tutorial.current).toBe(0)

    store.tutorial.finish(false)
    expect(store.document.getDocument()).toEqual(original)
    expect(store.history.canUndo).toBe(originalHistory)
  })

  it.each(builtinTutorials)(
    'fills every text operation using the real variable editor ($id)',
    async (course) => {
      const ctx = createEditorRuntime()
      const root = document.createElement('div')
      root.innerHTML =
        '<div data-dialog-host data-dialog-active="true"><div data-dialog-panel><div data-inspector-key="text"></div></div></div>'
      document.body.append(root)
      const visible = vi
        .spyOn(HTMLElement.prototype, 'getClientRects')
        .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
      const scroll = vi.fn()
      const wrapper = mount(VariableTextField, {
        attachTo: root.querySelector('[data-inspector-key="text"]') as Element,
        global: {
          provide: {
            [EditorContextKey]: ctx,
            [ZIndexKey]: ctx.zIndex,
          },
        },
        props: {
          modelValue: 'Original {{ $document.pageNumber }}',
          multiline: true,
        },
      })
      const editor = wrapper.get('[data-component="variable-text__editor"]')
        .element as HTMLElement
      editor.scrollIntoView = scroll
      const blur = vi.fn()
      editor.addEventListener('blur', blur)

      try {
        const operations = buildTutorialOperations(
          course,
          ctx.elements.get('text'),
        ).filter(
          (operation) =>
            operation.action === 'input' &&
            operation.target.id === 'dialog.inspector' &&
            operation.target.params?.key === 'text',
        )
        expect(operations.length).toBeGreaterThan(5)
        for (const operation of operations) {
          expect(resolveTutorialTarget(ctx, root, operation.target)).toBe(
            editor,
          )
          await performTutorialOperation(
            ctx,
            root,
            operation,
            new AbortController().signal,
            { replay: true },
          )
          expect(getTextInput(editor)?.read()).toBe(operation.value)
          expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([
            operation.value,
          ])
          if (operation.value?.includes('{{')) {
            expect(
              wrapper.findAll('[data-component="variable-text__chip"]').length,
            ).toBeGreaterThan(0)
          }
        }
        expect(blur).toHaveBeenCalledTimes(operations.length)
        const control = getTextInput(editor)
        wrapper.unmount()
        expect(control).toBeDefined()
        expect(getTextInput(editor)).toBeUndefined()
      } finally {
        if (wrapper.exists()) {
          wrapper.unmount()
        }
        visible.mockRestore()
        root.remove()
        ctx.dispose?.()
      }
    },
  )

  it('does not advance from manual input even when text matches the demonstration', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    document.body.append(root)
    const visible = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
    const operations = buildTutorialOperations(builtinTutorials[0])
      .slice(0, 2)
      .map((operation, index) => {
        return {
          ...operation,
          action: index === 0 ? ('input' as const) : ('inspect' as const),
          target: {
            input: true,
            selector: '[data-component="variable-text"]',
          },
          value: 'Page {{ $document.pageNumber }}',
        }
      })
    ctx.plugins.trustHostPlugin(tutorialsPlugin)
    ctx.plugins.use(tutorialsPlugin)
    ctx.store().tutorial.open()
    ctx.store().tutorial.start('delivery', operations)
    const playback = mount(
      defineComponent({
        setup() {
          useTutorialPlayback(ctx, () => root)
          return () => null
        },
      }),
    )
    const wrapper = mount(VariableTextField, {
      attachTo: root,
      global: {
        provide: { [EditorContextKey]: ctx, [ZIndexKey]: ctx.zIndex },
      },
      props: { modelValue: '', multiline: true },
    })
    const editor = wrapper.get('[data-component="variable-text__editor"]')
    const editorElement = editor.element as HTMLElement
    editorElement.scrollIntoView = vi.fn()
    vi.spyOn(editorElement, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 20, 20),
    )

    try {
      await vi.advanceTimersByTimeAsync(20)
      await wrapper.setProps({ modelValue: operations[0].value })
      expect(editor.text()).toContain('当前页码')
      await editor.trigger('input')
      await vi.advanceTimersByTimeAsync(200)
      editorElement.textContent = 'Not finished'
      await editor.trigger('input')
      await vi.advanceTimersByTimeAsync(200)
      expect(ctx.store().tutorial.current).toBe(0)
      await wrapper.setProps({ modelValue: 'Different' })
      await wrapper.setProps({ modelValue: operations[0].value })
      await editor.trigger('input')
      await vi.advanceTimersByTimeAsync(400)
      expect(ctx.store().tutorial.current).toBe(0)
    } finally {
      playback.unmount()
      wrapper.unmount()
      visible.mockRestore()
      root.remove()
      ctx.dispose?.()
    }
  })

  it('hides focus for collapsed and closing targets and clears it between steps', async () => {
    const ctx = createEditorRuntime()
    ctx.plugins.trustHostPlugin(tutorialsPlugin)
    ctx.plugins.use(tutorialsPlugin)
    const root = document.createElement('div')
    const rootBounds = vi
      .spyOn(root, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(40, 30, 800, 600))
    root.innerHTML =
      '<div data-dialog-host data-dialog-active="true"><button></button></div>'
    document.body.append(root)
    const button = root.querySelector('button')
    if (!button) {
      throw new Error('Missing tutorial target')
    }

    button.scrollIntoView = vi.fn()
    const visible = vi
      .spyOn(button, 'getClientRects')
      .mockReturnValue([
        new DOMRect(120, 80, 100, 30),
      ] as unknown as DOMRectList)
    const bounds = vi
      .spyOn(button, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(120, 80, 100, 30))
    const tutorial = ctx.store().tutorial
    const operations = buildTutorialOperations(builtinTutorials[0])
      .slice(0, 2)
      .map((operation) => {
        return { ...operation, target: { selector: 'button' } }
      })
    tutorial.open()
    tutorial.start('delivery', operations)
    let playback: ReturnType<typeof useTutorialPlayback> | undefined
    const wrapper = mount(
      defineComponent({
        setup() {
          playback = useTutorialPlayback(ctx, () => root)
          return () => null
        },
      }),
    )
    try {
      await vi.advanceTimersByTimeAsync(20)
      expect(playback?.target.value).toBe(button)
      expect(playback?.ringStyle.value.left).toBe('120px')
      expect(playback?.ringStyle.value.top).toBe('80px')

      bounds.mockReturnValue(new DOMRect())
      await vi.advanceTimersByTimeAsync(20)
      expect(playback?.target.value).toBeUndefined()
      bounds.mockReturnValue(new DOMRect(120, 80, 100, 30))
      await vi.advanceTimersByTimeAsync(20)
      expect(playback?.target.value).toBe(button)

      root.firstElementChild?.setAttribute('data-dialog-active', 'false')
      await vi.advanceTimersByTimeAsync(20)
      expect(playback?.target.value).toBeUndefined()
      root.firstElementChild?.setAttribute('data-dialog-active', 'true')
      await vi.advanceTimersByTimeAsync(20)

      tutorial.next()
      expect(playback?.target.value).toBeUndefined()
      await vi.advanceTimersByTimeAsync(20)
      expect(playback?.target.value).toBe(button)
    } finally {
      wrapper.unmount()
      visible.mockRestore()
      bounds.mockRestore()
      rootBounds.mockRestore()
      root.remove()
      ctx.dispose?.()
    }
  })

  it('only starts the delivery tutorial through the command and store', () => {
    const ctx = createEditorRuntime()
    ctx.plugins.trustHostPlugin(tutorialsPlugin)
    ctx.plugins.use(tutorialsPlugin)
    const store = ctx.store()
    const document = store.document.getDocument()

    try {
      expect(builtinTutorials.map((course) => course.id)).toEqual(['delivery'])
      store.tutorial.open()
      for (const id of ['purchase', 'expense', 'unknown']) {
        ctx.commands.invoke('tutorial.start', id)
        store.tutorial.start(id)
        expect(store.tutorial.phase).toBe('list')
        expect(store.tutorial.course).toBeUndefined()
        expect(store.document.getDocument()).toEqual(document)
      }

      ctx.commands.invoke('tutorial.start', 'delivery')
      expect(store.tutorial.phase).toBe('running')
      expect(store.tutorial.course?.id).toBe('delivery')
    } finally {
      ctx.dispose?.()
    }
  })

  it('updates playback instructions when the locale changes without resetting progress', () => {
    const ctx = createEditorRuntime()
    ctx.plugins.trustHostPlugin(tutorialsPlugin)
    ctx.plugins.use(tutorialsPlugin)
    const tutorial = ctx.store().tutorial
    const locale = i18n.global.locale.value
    const englishMessages = i18n.global.getLocaleMessage('en')
    try {
      i18n.global.setLocaleMessage('en', {
        designer: {
          tutorialPlayback: {
            clickTitle: 'Click the highlighted control',
            inspectTitle: 'Inspect this interface',
          },
        },
      })
      tutorial.open()
      ctx.commands.invoke('tutorial.start', 'delivery')
      tutorial.next()
      i18n.global.locale.value = 'en'
      expect(tutorial.current).toBe(1)
      expect(tutorial.operation?.title).toBe('Click the highlighted control')
    } finally {
      i18n.global.locale.value = locale
      i18n.global.setLocaleMessage('en', englishMessages)
      ctx.dispose?.()
    }
  })

  it('advances detailed instructions without generating hidden document content', () => {
    const store = createStore()
    const operations = buildTutorialOperations(builtinTutorials[0])
    store.tutorial.open()
    store.tutorial.start('delivery', operations)
    const before = store.document.getDocument()
    for (let index = 0; index < 20; index += 1) {
      store.tutorial.next()
    }
    expect(store.document.getDocument()).toEqual(before)
    expect(store.tutorial.current).toBe(20)
    expect(
      operations.filter((operation) => operation.action === 'draw').length,
    ).toBeGreaterThan(5)
    expect(
      operations.some((operation) => operation.action === 'contextmenu'),
    ).toBe(true)
    expect(
      operations.some(
        (operation) => operation.target.id === 'canvas.background',
      ),
    ).toBe(false)
    expect(
      operations.some((operation) =>
        [
          'view.newGuide',
          'data.manageRepeatGroups',
          'data.manageFollowBlocks',
        ].some((command) => operation.target.params?.id === command),
      ),
    ).toBe(false)
    expect(
      operations.filter(
        (operation) =>
          operation.target.id === 'command' &&
          operation.target.params?.id === 'file.pageSetup',
      ),
    ).toHaveLength(1)
    expect(
      operations.some(
        (operation) => operation.target.id === 'dialog.inspector',
      ),
    ).toBe(true)
    store.tutorial.finish(false)
  })

  it('advances the script without changing the document outside the demonstrated operation', () => {
    const store = createStore()
    const operations = buildTutorialOperations(builtinTutorials[0])
    store.tutorial.open()
    store.tutorial.start('delivery', operations)
    const expected = operations.find((operation) => operation.elementId)
    const pageId = store.document.getDocument().pages[0].id
    const stray = store.element.add('text', { height: 10, width: 10 })
    const kept = store.element.add(
      'text',
      { height: 8, id: expected?.elementId, width: 20 },
      pageId,
    )
    expect(stray).toBeDefined()
    store.tutorial.next()
    const ids = store.document
      .getDocument()
      .pages[0].elements.map((node) => node.id)
    expect(ids).toEqual([stray?.id, kept?.id])
    store.tutorial.finish(false)
  })

  it('switches to the owning dialog tab before editing any inspector field in every tutorial', () => {
    const ctx = createEditorRuntime()

    try {
      const definition = ctx.elements.get('text')
      const sections = [
        ...(definition?.inspectorSections ?? []),
        ...(ctx.elements.get('table')?.inspectorSections ?? []),
      ]

      expect(definition).toBeDefined()

      for (const course of builtinTutorials) {
        const operations = buildTutorialOperations(course, definition)
        let activeTab = '__basic__'

        for (const operation of operations) {
          const target = operation.target

          if (
            target.id === 'dialog.tab' ||
            target.id === 'dialog.settings-group'
          ) {
            activeTab = String(target.params?.text ?? activeTab)
          } else if (operation.action === 'contextmenu') {
            activeTab = '__basic__'
          }

          const key =
            target.id === 'dialog.inspector' ? target.params?.key : undefined

          if (!key) {
            continue
          }

          const section = sections.find((entry) =>
            entry.fields.some((field) => field.key === key),
          )

          expect(section).toBeDefined()
          expect(
            activeTab,
            `${course.id}: ${operation.id} edits "${key}" without opening its tab`,
          ).toBe(section?.tab ?? section?.title)
        }
      }
    } finally {
      ctx.dispose?.()
    }
  })

  it('sets the tutorial font size when it differs from the registered default', () => {
    const ctx = createEditorRuntime()

    try {
      const definition = ctx.elements.get('text')

      expect(definition?.createProps().fontSize).toBe(12)

      for (const course of builtinTutorials) {
        const operations = buildTutorialOperations(course, definition)
        const drawings = operations.filter(
          (operation) => operation.action === 'draw',
        )
        const textDrawCount = operations.filter(
          (operation) =>
            operation.target.id === 'toolbar.element-tool' &&
            operation.target.params?.type === 'text',
        ).length
        const fontSizeInputs = operations.filter(
          (operation) =>
            operation.target.id === 'dialog.inspector' &&
            operation.target.params?.key === 'fontSize',
        )

        expect(drawings.length).toBe(textDrawCount + 1)
        expect(fontSizeInputs).toHaveLength(textDrawCount)
        expect(
          fontSizeInputs.some((operation) => operation.value === '10'),
        ).toBe(true)
      }
    } finally {
      ctx.dispose?.()
    }
  })

  it('resolves active nested dialogs and excludes closing dialogs and SVG icons', () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    root.innerHTML =
      '<div data-dialog-host data-dialog-active="true"><div data-dialog-panel><input id="name"><svg id="close"></svg><button id="close"></button></div></div><div data-dialog-host data-dialog-active="false"><div data-dialog-panel><input id="name"></div></div>'
    document.body.append(root)
    const visible = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
    expect(
      resolveTutorialTarget(ctx, root, { selector: '$dialog #name' }),
    ).toBe(root.querySelector('input'))
    expect(
      resolveTutorialTarget(ctx, root, { selector: '$dialog #close' }),
    ).toBe(root.querySelector('button'))
    expect(
      resolveTutorialTarget(ctx, root, {
        selector: '[data-dialog-host][data-dialog-active="false"] input',
      }),
    ).toBeUndefined()
    visible.mockRestore()
    root.remove()
    ctx.dispose?.()
  })

  it('cancels a pending operation before changing user content', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    const input = document.createElement('input')
    input.value = 'original'
    input.scrollIntoView = vi.fn()
    root.append(input)
    document.body.append(root)
    const visible = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
    const controller = new AbortController()
    const pending = performTutorialOperation(
      ctx,
      root,
      {
        action: 'input',
        body: '',
        id: 'input',
        target: { selector: 'input' },
        title: '',
        value: 'changed',
      },
      controller.signal,
    )
    await nextTick()
    controller.abort()
    await vi.advanceTimersByTimeAsync(1000)
    await pending
    expect(input.value).toBe('original')
    visible.mockRestore()
    root.remove()
    ctx.dispose?.()
  })

  it('selects drawn elements like a real draw so non-inline elements accept the following context menu', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    const surface = document.createElement('div')
    surface.dataset.pageSurface = ctx.store().scope.active.id
    surface.scrollIntoView = vi.fn()
    root.append(surface)
    document.body.append(root)
    const visible = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
    const draw = buildTutorialOperations(builtinTutorials[0]).find(
      (operation) =>
        operation.action === 'draw' &&
        !ctx.elements.get(String((operation.args?.(ctx) ?? [])[0]))
          ?.inlineEditable,
    )
    if (!draw?.elementId) {
      throw new Error('Missing non-inline tutorial draw operation')
    }

    const signal = new AbortController().signal
    const first = performTutorialOperation(ctx, root, draw, signal)
    await vi.runAllTimersAsync()
    await first
    expect(ctx.store().selection.ids).toEqual([draw.elementId])

    ctx.store().selection.clear()
    const replay = performTutorialOperation(ctx, root, draw, signal, {
      replay: true,
    })
    await vi.runAllTimersAsync()
    await replay
    expect(ctx.store().selection.ids).toEqual([draw.elementId])
    expect(
      ctx
        .store()
        .scope.active.elements.filter((node) => node.id === draw.elementId),
    ).toHaveLength(1)
    visible.mockRestore()
    root.remove()
    ctx.dispose?.()
  })

  it('fires blur commits for demonstrated input even when the page has no system focus', async () => {
    const ctx = createEditorRuntime()
    const root = document.createElement('div')
    const input = document.createElement('input')
    input.scrollIntoView = vi.fn()
    root.append(input)
    document.body.append(root)
    const visible = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList)
    const focus = vi
      .spyOn(HTMLElement.prototype, 'focus')
      .mockImplementation(() => undefined)
    const blur = vi
      .spyOn(HTMLElement.prototype, 'blur')
      .mockImplementation(() => undefined)
    const committed: string[] = []
    input.addEventListener('blur', () => committed.push(input.value))

    const pending = performTutorialOperation(
      ctx,
      root,
      {
        action: 'input',
        body: '',
        id: 'input',
        target: { selector: 'input' },
        title: '',
        value: 'name',
      },
      new AbortController().signal,
    )
    await vi.runAllTimersAsync()
    await pending
    expect(committed).toEqual(['name'])
    focus.mockRestore()
    blur.mockRestore()
    visible.mockRestore()
    root.remove()
    ctx.dispose?.()
  })

  it('publishes tutorial actions and generated layout operations through the shared event bus', () => {
    const store = createStore()
    const events = new TypedEventBus<DesignerEventMap>()
    const dispose = bindStoreEvents(store, events)
    const seen: string[] = []
    const stop = events.on('*', (type) => seen.push(String(type)))
    store.tutorial.open()
    store.tutorial.start('delivery')
    for (let step = 1; step < tutorialSteps.length; step += 1) {
      store.tutorial.next()
    }
    expect(seen).toEqual(
      expect.arrayContaining([
        'action:tutorial.start',
        'action:tutorial.next',
        'template:added',
        'template:applied',
        'follow-block:created',
        'page:added',
      ]),
    )
    store.tutorial.finish(false)
    stop()
    dispose()
  })

  it.each(builtinTutorials)(
    'creates a complete printable $id template',
    (course) => {
      const store = createStore()
      store.tutorial.open()
      store.tutorial.start(course.id)
      for (let step = 1; step < tutorialSteps.length; step += 1) {
        store.tutorial.next()
      }
      const template = store.document.getDocument()
      expect(store.view.settings.previewWithData).toBe(true)
      expect(template.name).not.toBe('Original')
      expect(template.pages).toHaveLength(2)
      expect(template.pages[0]).toMatchObject({
        height: course.height,
        width: course.width,
      })
      expect(
        template.templates?.find((item) => item.id === 'tutorial-template'),
      ).toMatchObject({
        evenPage: { margins: { left: 12, right: 18 } },
        facingPages: true,
        page: { margins: { left: 18, right: 12 } },
      })
      expect(template.repeatGroups ?? []).toHaveLength(0)
      expect(template.followBlocks).toHaveLength(1)
      expect(
        findBindingField(template.dataSources ?? [], 'bill.items'),
      ).toMatchObject({
        field: { type: 'array' },
        source: { key: 'bill', type: 'object' },
      })
      const result = expandDocument(template, buildSampleInput(template))
      expect(result.warnings).toEqual([])
      expect(result.document.pages.length).toBeGreaterThan(2)
      const tables = result.document.pages.flatMap((page) =>
        page.elements.filter((node) => node.type === 'table'),
      )
      expect(tables.length).toBeGreaterThan(1)
      expect(
        tables.flatMap((node) => node.props.rows as string[][]),
      ).toHaveLength(course.itemCount)
      expect(
        result.document.pages.some((page) =>
          page.elements.some(
            (node) => node.type === 'text' && node.props.text === '{{ name }}',
          ),
        ),
      ).toBe(false)
      const texts = result.document.pages.flatMap((page) =>
        page.elements
          .filter((node) => node.type === 'text')
          .map((node) => String(node.props.text ?? '')),
      )
      expect(texts.some((text) => text.includes('{{'))).toBe(false)
      expect(texts.filter((text) => text.includes('金额合计'))).toHaveLength(1)
      const summaryIndex = result.document.pages.findIndex((page) =>
        page.elements.some((node) =>
          String(node.props.text).includes('金额合计'),
        ),
      )
      const lastDetailIndex = result.document.pages
        .map((page) => page.elements.some((node) => node.type === 'table'))
        .lastIndexOf(true)
      expect(lastDetailIndex).toBeGreaterThanOrEqual(0)
      expect(summaryIndex).toBeGreaterThanOrEqual(lastDetailIndex)
      expect(summaryIndex - lastDetailIndex).toBeLessThanOrEqual(1)
      for (const page of result.document.pages) {
        for (const node of page.elements) {
          expect(node.x).toBeGreaterThanOrEqual(0)
          expect(node.x + node.width).toBeLessThanOrEqual(page.width + 0.001)
          expect(node.y + node.height).toBeLessThanOrEqual(page.height + 0.001)
        }
      }
      store.tutorial.next()
      expect(store.tutorial.phase).toBe('finish')
      store.tutorial.finish(true)
      expect(store.document.dirty).toBe(true)
      store.history.undo()
      expect(store.document.data.name).toBe('Original')
    },
  )

  it('restores dirty content, redo history, selection, template scope and view on early exit', () => {
    const store = createStore()
    const template = store.template.create()
    store.template.enterEdit(template.id)
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text')
    }
    store.selection.set([node.id])
    store.document.rename('Unsaved')
    store.document.rename('Redo target')
    store.history.undo()
    store.template.enterEdit(template.id)
    store.selection.set([node.id])
    store.view.setZoom(0.8)
    store.view.updateSettings({ previewWithData: true, showMargins: false })
    const before = store.document.getDocument()
    store.tutorial.open()
    store.tutorial.start('delivery')
    store.tutorial.next()
    store.tutorial.next()
    store.tutorial.requestFinish()
    expect(store.tutorial.phase).toBe('finish')
    store.tutorial.finish(false)
    expect(store.document.getDocument()).toEqual(before)
    expect(store.document.dirty).toBe(true)
    expect(store.selection.ids).toEqual([node.id])
    expect(store.template.editingId).toBe(template.id)
    expect(store.view.zoom).toBe(0.8)
    expect(store.view.settings).toMatchObject({
      previewWithData: true,
      showMargins: false,
    })
    expect(store.history.canRedo).toBe(true)
    store.history.redo()
    expect(store.document.data.name).toBe('Redo target')
  })

  it('suspends autosave and host save until a session finishes', async () => {
    const storage = { get: vi.fn(), set: vi.fn() }
    const onSave = vi.fn()
    const store = createStore({ onSave, storage })
    store.document.rename('Unsaved')
    await nextTick()
    store.tutorial.open()
    store.tutorial.start('delivery')
    store.tutorial.next()
    await nextTick()
    vi.advanceTimersByTime(1000)
    expect(storage.set).not.toHaveBeenCalled()
    await store.document.save()
    expect(onSave).not.toHaveBeenCalled()
    store.tutorial.finish(false)
    await nextTick()
    vi.advanceTimersByTime(1000)
    expect(JSON.parse(storage.set.mock.calls[0]?.[0])).toMatchObject({
      name: 'Unsaved',
    })
  })
})

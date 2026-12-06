import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'

import type { Designer } from '../../designer-types'
import type { MountedDesigner } from '../types'

import { createDesigner, createErrorRuntime, trans } from '../..'
import { BLANK_TEMPLATE_ID, createPage } from '../../core/document-model'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { getDesignerContext } from '../facade/bindings'
import PrintDesignerFrame from '../frame/print-designer-frame.vue'
import { attachDesigner } from '../mount-print-designer'

registerBuiltinElements()

vi.mock('virtual:print-studio-frame', () => {
  return { default: { css: '', script: '' } }
})

vi.mock('../frame/host', async () => {
  const { mountDesignerView } = await import('../frame/view')
  return {
    createDesignerFrame(
      container: HTMLElement,
      props: Parameters<typeof mountDesignerView>[1],
    ) {
      const frame = document.createElement('iframe')
      container.append(frame)
      const owner = frame.contentDocument
      if (!owner) {
        throw new Error('Missing iframe document')
      }
      const unmount = mountDesignerView(owner.body, props)
      return () => {
        unmount()
        frame.remove()
      }
    },
  }
})

const shell = vi.hoisted(() => {
  return { error: undefined as string | undefined }
})

vi.mock('../components/designer-shell.vue', () => {
  return {
    default: {
      render() {
        if (shell.error) {
          throw shell.error
        }
        return h('div', { 'data-workspace': '' })
      },
    },
  }
})

const designers: MountedDesigner[] = []
const studios: Designer[] = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    return setTimeout(() => callback(performance.now()), 16)
  })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => clearTimeout(frame))
  vi.stubGlobal('matchMedia', () => {
    return { matches: true }
  })
})

afterEach(() => {
  for (const designer of designers.splice(0)) {
    designer.unmount()
  }
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  document.body.replaceChildren()
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  shell.error = undefined
})

function createStudio() {
  const studio = createDesigner()
  studios.push(studio)
  return studio
}

function createContainer() {
  const container = document.createElement('div')
  document.body.append(container)
  return container
}

function mountDesigner(
  options: Parameters<typeof attachDesigner>[1] = {},
  container = createContainer(),
) {
  const designer = attachDesigner(container, options)
  designers.push(designer)
  return designer
}

describe('framework independent designer mounting', () => {
  it('opens a blank document and allows programmatic creation in a mounted designer', async () => {
    const designer = mountDesigner({
      storage: { get: () => null, set: vi.fn() },
    })

    await vi.advanceTimersByTimeAsync(1300)
    await designer.ready
    const ctx = getDesignerContext(designer.studio)
    expect(ctx.commands.get('file.new')?.group).toBe('file')
    const document = designer.studio.document.data
    expect(document.name).toBe(trans('core.documentModel.defaultDocumentName'))
    expect(document.pages).toHaveLength(1)
    expect(document.pages[0]).toMatchObject({
      elements: [],
      guides: [],
      height: 297,
      width: 210,
    })
    expect(document.templates).toEqual([
      expect.objectContaining({
        id: BLANK_TEMPLATE_ID,
        page: expect.objectContaining({ elements: [], guides: [] }),
      }),
    ])
    expect(document.dataSources).toEqual([])
    expect(document.repeatGroups).toEqual([])
    expect(designer.studio.document.dirty).toBe(false)
    expect(ctx.getSelection().ids).toEqual([])
    designer.studio.document.create()
    expect(ctx.store().ui.activeDialog.name).toBeNull()
    expect(designer.studio.document.data.pages[0].elements).toHaveLength(0)
  })

  it('preserves the saved document, custom factory and preset initialization priorities', () => {
    const factory = vi.fn(() => {
      return {
        name: 'Factory document',
        pages: [createPage()],
        version: '1.0',
      }
    })
    const saved = JSON.stringify({
      name: 'Saved document',
      pages: [
        { elements: [], height: 297, id: 'saved', name: 'Saved', width: 210 },
      ],
      version: '1.0',
    })
    const restored = mountDesigner({
      createDocument: factory,
      storage: { get: () => saved, set: vi.fn() },
    })
    expect(restored.studio.document.data.name).toBe('Saved document')
    expect(factory).not.toHaveBeenCalled()

    const custom = mountDesigner({ createDocument: factory })
    expect(custom.studio.document.data.name).toBe('Factory document')

    const preset = {
      key: 'order',
      label: 'Orders',
      schema: [],
      type: 'object' as const,
    }
    const withPresets = mountDesigner({ presets: { dataSources: [preset] } })
    expect(withPresets.studio.document.data.dataSources).toEqual([preset])
  })

  it('mounts into an owned child and releases UI plugins while retaining external document and history', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const originalPlugins = ctx.plugins.list()
    const retained = document.createElement('span')
    const container = createContainer()
    container.append(retained)
    const cleanup = vi.fn()
    const dirtyChange = vi.fn()
    const designer = mountDesigner(
      {
        onDirtyChange: dirtyChange,
        plugins: [
          {
            manifest: {
              apiVersion: '1.0',
              id: 'test:mounted',
              permissions: ['commands'],
              version: '1.0.0',
            },
            setup: () => cleanup,
          },
        ],
        studio,
      },
      container,
    )
    await vi.advanceTimersByTimeAsync(1300)
    await designer.ready
    expect(
      container
        .querySelector('iframe')
        ?.contentDocument?.querySelector('[data-workspace]'),
    ).not.toBeNull()
    studio.document.rename('Edited')
    await vi.advanceTimersByTimeAsync(0)
    expect(dirtyChange).toHaveBeenCalledWith(true)
    designer.unmount()
    designer.unmount()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(ctx.plugins.list()).toEqual(originalPlugins)
    expect(ctx.root).toBeUndefined()
    expect([...container.children]).toEqual([retained])
    studio.history.undo()
    expect(studio.document.data.name).not.toBe('Edited')
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    })
    document.body.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    const remounted = mountDesigner({ studio }, container)
    await vi.advanceTimersByTimeAsync(1300)
    await remounted.ready
    expect(
      container
        .querySelector('iframe')
        ?.contentDocument?.querySelector('[data-workspace]'),
    ).not.toBeNull()
  })

  it('installs manifest-less host plugins and releases them with the view', async () => {
    const cleanup = vi.fn()
    const setup = vi.fn(() => cleanup)
    const designer = mountDesigner({
      plugins: [{ name: 'host:plain', setup }],
    })
    await vi.advanceTimersByTimeAsync(1300)
    await designer.ready
    expect(setup).toHaveBeenCalledOnce()
    designer.unmount()
    expect(cleanup).toHaveBeenCalledOnce()
  })

  it('rejects duplicate containers and duplicate studio views without disturbing the first view', async () => {
    const studio = createStudio()
    const container = createContainer()
    const first = mountDesigner({ studio }, container)
    expect(() => mountDesigner({}, container)).toThrow('already mounted')
    expect(() => mountDesigner({ studio })).toThrow('already mounted')
    await vi.advanceTimersByTimeAsync(1300)
    await first.ready
    expect(
      container
        .querySelector('iframe')
        ?.contentDocument?.querySelector('[data-workspace]'),
    ).not.toBeNull()
  })

  it('cancels pending readiness and destroys an internally owned studio', async () => {
    const setup = vi.fn()
    const designer = mountDesigner({
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:cancel',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup,
        },
      ],
    })
    const cancelled = expect(designer.ready).rejects.toMatchObject({
      name: 'AbortError',
    })
    designer.unmount()
    await cancelled
    await vi.advanceTimersByTimeAsync(1300)
    expect(setup).not.toHaveBeenCalled()
    expect(() => designer.studio.document.data).toThrow('disposed')
  })

  it('stops startup when unmounted during asynchronous plugin setup', async () => {
    const studio = createStudio()
    const cleanup = vi.fn()
    const nextSetup = vi.fn()
    const onStageChange = vi.fn()
    let resolve: (dispose: typeof cleanup) => void = () => {}
    const pending = new Promise<typeof cleanup>((finish) => {
      resolve = finish
    })
    const setup = vi.fn(() => pending)
    const designer = mountDesigner({
      plugins: [
        {
          manifest: { apiVersion: '1.0', id: 'test:pending', version: '1.0.0' },
          setup,
        },
        { name: 'host:next', setup: nextSetup },
      ],
      startup: { onStageChange },
      studio,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(setup).toHaveBeenCalledOnce()

    designer.unmount()
    expect(getDesignerContext(studio).plugins.has('test:pending')).toBe(false)
    resolve(cleanup)
    await expect(designer.ready).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(1300)
    expect(cleanup).toHaveBeenCalledOnce()
    expect(nextSetup).not.toHaveBeenCalled()
    expect(onStageChange.mock.calls).toEqual([['modules'], ['designer']])
  })

  it('unmounts before the external studio is disposed, including during startup', async () => {
    const studio = createStudio()
    const container = createContainer()
    const designer = mountDesigner({ studio }, container)
    const cancelled = expect(designer.ready).rejects.toMatchObject({
      name: 'AbortError',
    })
    studio.dispose()
    await cancelled
    await vi.advanceTimersByTimeAsync(1300)
    expect(container.children).toHaveLength(0)
    expect(() => studio.document.data).toThrow('disposed')
  })

  it.each(['studio', 'context'])(
    'unmounts a ready designer when its %s is disposed',
    async (target) => {
      const studio = createStudio()
      const context = getDesignerContext(studio)
      const container = createContainer()
      const cleanup = vi.fn()
      const designer = mountDesigner(
        {
          plugins: [
            {
              manifest: {
                apiVersion: '1.0',
                id: 'test:dispose',
                permissions: ['commands'],
                version: '1.0.0',
              },
              setup: () => cleanup,
            },
          ],
          studio,
        },
        container,
      )
      await vi.advanceTimersByTimeAsync(1300)
      await designer.ready
      if (target === 'studio') {
        studio.dispose()
      } else {
        context.dispose?.()
      }
      expect(container.children).toHaveLength(0)
      expect(cleanup).toHaveBeenCalledOnce()
      expect(context.root).toBeUndefined()
      designer.unmount()
    },
  )

  it('rejects failed startup, reports errors once and cleans partially installed plugins', async () => {
    const error = new Error('startup failed')
    const onError = vi.fn()
    const cleanup = vi.fn()
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const originalPlugins = ctx.plugins.list()
    const designer = mountDesigner({
      onError,
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:first',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup: () => cleanup,
        },
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:failure',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup: () => {
            throw error
          },
        },
      ],
      studio,
    })
    const failed = expect(designer.ready).rejects.toBe(error)
    await vi.advanceTimersByTimeAsync(1300)
    await failed
    await studio.errors.capture(error)
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    designer.unmount()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(ctx.plugins.list()).toEqual(originalPlugins)
  })

  it('preserves preinstalled and subsequently replaced plugins', async () => {
    const studio = createStudio()
    const ctx = getDesignerContext(studio)
    const retained = vi.fn()
    const original = vi.fn()
    const replacement = vi.fn()
    ctx.plugins.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:retained',
        permissions: ['commands'],
        version: '1.0.0',
      },
      setup: () => retained,
    })
    const designer = mountDesigner({
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:retained',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup: vi.fn(),
        },
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:replaced',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup: () => original,
        },
      ],
      studio,
    })
    await vi.advanceTimersByTimeAsync(1300)
    await designer.ready
    ctx.plugins.dispose('test:replaced')
    ctx.plugins.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:replaced',
        permissions: ['commands'],
        version: '1.0.0',
      },
      setup: () => replacement,
    })
    designer.unmount()
    expect(retained).not.toHaveBeenCalled()
    expect(original).toHaveBeenCalledOnce()
    expect(replacement).not.toHaveBeenCalled()
  })
})

describe('framework independent subscriptions', () => {
  it('provides stable immutable snapshots, synchronous notifications and unsubscribe', () => {
    const studio = createStudio()
    const initial = studio.state.getSnapshot()
    const snapshots: ReturnType<typeof studio.state.getSnapshot>[] = []
    const off = studio.state.subscribe(() => {
      snapshots.push(studio.state.getSnapshot())
    })
    expect(studio.state.getSnapshot()).toBe(initial)
    studio.document.rename('Changed')
    expect(studio.state.getSnapshot()).toMatchObject({
      canUndo: true,
      dirty: true,
    })
    expect(snapshots.at(-1)).toBe(studio.state.getSnapshot())
    const element = studio.page.active?.elements.add({ type: 'text' })
    if (!element) {
      throw new Error('Missing element')
    }
    studio.selection.set([element])
    expect(studio.state.getSnapshot().selectionIds).toEqual([element.id])
    expect(initial.selectionIds).toEqual([])
    expect(Object.isFrozen(studio.state.getSnapshot())).toBe(true)
    expect(Object.isFrozen(studio.state.getSnapshot().selectionIds)).toBe(true)
    off()
    const count = snapshots.length
    studio.selection.clear()
    expect(snapshots).toHaveLength(count)
  })

  it('observes errors once before rules and isolates failing observers', async () => {
    const failure = vi.fn()
    const rule = vi.fn(() => {
      return { handled: true }
    })
    const errors = createErrorRuntime({
      onFailure: failure,
      rules: [{ handle: rule, match: () => true }],
    })
    const observerFailure = new Error('observer failed')
    const offFailing = errors.subscribe(() => {
      throw observerFailure
    })
    const listener = vi.fn()
    const off = errors.subscribe(listener)
    const error = new Error('operation failed')
    await errors.capture(error)
    await errors.capture(error)
    expect(listener).toHaveBeenCalledOnce()
    expect(failure).toHaveBeenCalledWith(
      observerFailure,
      expect.objectContaining({ error }),
    )
    expect(rule).toHaveBeenCalledOnce()
    off()
    offFailing()
    await errors.capture(new Error('another error'))
    expect(listener).toHaveBeenCalledOnce()
  })
})

describe('studio unified mounting', () => {
  async function mountAndWait(
    studio: Designer,
    options: Parameters<Designer['mount']>[0],
  ) {
    const mounting = studio.mount(options)
    await vi.advanceTimersByTimeAsync(1300)
    await mounting
  }

  function assertWorkspace(container: HTMLElement) {
    expect(
      container
        .querySelector('iframe')
        ?.contentDocument?.querySelector('[data-workspace]'),
    ).not.toBeNull()
  }

  it('mounts by element or selector, awaits readiness and unmounts without losing state', async () => {
    const studio = createStudio()
    const container = createContainer()
    container.id = 'unified-mount-target'
    await mountAndWait(studio, { el: container })
    assertWorkspace(container)
    studio.document.rename('Unified')
    studio.unmount()
    studio.unmount()
    expect(container.children).toHaveLength(0)
    expect(studio.document.data.name).toBe('Unified')
    await mountAndWait(studio, { el: '#unified-mount-target' })
    assertWorkspace(container)
    studio.unmount()
    expect(container.children).toHaveLength(0)
  })

  it('rejects concurrent mounts and accepts remount after unmount', async () => {
    const studio = createStudio()
    const container = createContainer()
    await mountAndWait(studio, { el: container })
    await expect(studio.mount({ el: container })).rejects.toThrow(
      'already mounted',
    )
    assertWorkspace(container)
    studio.unmount()
    await mountAndWait(studio, { el: container })
    assertWorkspace(container)
    studio.unmount()
    expect(container.children).toHaveLength(0)
  })

  it('cancels a pending mount when unmount is called before readiness', async () => {
    const studio = createStudio()
    const container = createContainer()
    const mounting = studio.mount({ el: container })
    expect(container.querySelector('[data-startup-loading]')).not.toBeNull()
    const cancelled = expect(mounting).rejects.toMatchObject({
      name: 'AbortError',
    })
    studio.unmount()
    expect(container.children).toHaveLength(0)
    await cancelled
    expect(container.children).toHaveLength(0)
    await mountAndWait(studio, { el: container })
    assertWorkspace(container)
    studio.unmount()
  })

  it('allows the first progress callback to cancel mounting', async () => {
    const studio = createStudio()
    const container = createContainer()
    const stages: string[] = []
    const mounting = studio.mount({
      el: container,
      startup: {
        onStageChange(stage) {
          stages.push(stage)
          studio.unmount()
        },
      },
    })
    await expect(mounting).rejects.toMatchObject({ name: 'AbortError' })
    expect(stages).toEqual(['modules'])
    expect(container.children).toHaveLength(0)
  })

  it('allows the host to suppress the initial loading indicator', async () => {
    const studio = createStudio()
    const container = createContainer()
    const mounting = studio.mount({
      el: container,
      startup: { showLoading: false },
    })
    const cancelled = expect(mounting).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(container.querySelector('[data-startup-loading]')).toBeNull()
    studio.unmount()
    await cancelled
  })

  it('rejects a missing mount target and keeps the studio usable', async () => {
    const studio = createStudio()
    await expect(studio.mount({ el: '#missing-target' })).rejects.toThrow(
      'not found',
    )
    const container = createContainer()
    await mountAndWait(studio, { el: container })
    assertWorkspace(container)
    studio.unmount()
    expect(container.children).toHaveLength(0)
  })

  it('keeps the embedded root fallback visible when the first workspace render fails', async () => {
    const studio = createStudio()
    const container = createContainer()
    const error = 'Root render failed'
    const onError = vi.fn()
    shell.error = error
    studio.document.rename('Keep this document')

    const mounting = studio.mount({ el: container, onError })
    await vi.advanceTimersByTimeAsync(1300)
    await mounting

    const owner = container.querySelector('iframe')?.contentDocument
    const fallback = owner?.querySelector('[data-designer-fallback]')
    expect(fallback?.textContent).toContain(error)
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    shell.error = undefined
    fallback?.querySelector('button')?.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(owner?.querySelector('[data-workspace]')).not.toBeNull()
    expect(studio.document.data.name).toBe('Keep this document')
  })

  it('rejects and cleans up when the view fails to start, then allows remount', async () => {
    const studio = createStudio()
    const container = createContainer()
    const error = new Error('startup failed')
    const mounting = studio.mount({
      el: container,
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:unified-failure',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup: () => {
            throw error
          },
        },
      ],
    })
    const failure = expect(mounting).rejects.toBe(error)
    await vi.advanceTimersByTimeAsync(1300)
    await failure
    expect(container.children).toHaveLength(0)
    await mountAndWait(studio, { el: container })
    assertWorkspace(container)
    studio.unmount()
    expect(container.children).toHaveLength(0)
  })

  it('does not retain a failed view when the retry UI is hidden', async () => {
    const studio = createStudio()
    const container = createContainer()
    const onRetry = vi.fn()
    const error = new Error('Setup failed')
    const mounting = studio.mount({
      el: container,
      setup() {
        throw error
      },
      startup: { onRetry, showLoading: false },
    })
    const failed = expect(mounting).rejects.toBe(error)
    await vi.advanceTimersByTimeAsync(0)
    await failed

    expect(container.children).toHaveLength(0)
    expect(onRetry).not.toHaveBeenCalled()
  })

  it('restores the host document when unmounting a standalone designer', async () => {
    const studio = createStudio()
    const root = document.documentElement
    root.lang = 'fr'
    root.style.colorScheme = 'light'
    document.title = 'Host'
    try {
      await studio.mount({
        el: createContainer(),
        mode: 'standalone',
        startup: { showLoading: false },
      })
      expect(document.title).toBe(trans('app.app.browserTitle'))
      expect(root.lang).not.toBe('fr')
      expect(root.getAttribute('theme-mode')).toBe('dark')
      root.style.colorScheme = 'dark'

      const onError = vi.fn()
      const second = createStudio()
      const conflictingMount = second.mount({
        el: createContainer(),
        mode: 'standalone',
        onError,
      })
      const failed = expect(conflictingMount).rejects.toThrow(
        'A standalone designer is already mounted',
      )
      await vi.advanceTimersByTimeAsync(100)
      await failed
      expect(onError).toHaveBeenCalledOnce()

      studio.unmount()
      expect(document.title).toBe('Host')
      expect(root.lang).toBe('fr')
      expect(root.getAttribute('theme-mode')).toBeNull()
      expect(root.getAttribute('data-theme')).toBeNull()
      expect(root.style.colorScheme).toBe('light')
    } finally {
      studio.unmount()
      root.removeAttribute('lang')
      root.style.removeProperty('color-scheme')
      document.title = ''
    }
  })

  it('unmounts the mounted view when the studio is disposed', async () => {
    const studio = createStudio()
    const container = createContainer()
    await mountAndWait(studio, { el: container })
    assertWorkspace(container)
    studio.dispose()
    expect(container.children).toHaveLength(0)
    await expect(studio.mount({ el: container })).rejects.toThrow(
      'Designer has been disposed',
    )
  })
})

describe('Vue iframe designer mounting', () => {
  it('opens a blank document when creating its own context without presets', () => {
    const wrapper = mount(PrintDesignerFrame, { attachTo: createContainer() })
    try {
      expect(wrapper.vm.getDocument().name).toBe('未命名模板')
    } finally {
      wrapper.unmount()
    }
  })

  it('uses the latest save callback without recreating the owned context', async () => {
    const originalSave = vi.fn()
    const updatedSave = vi.fn()
    const wrapper = mount(PrintDesignerFrame, {
      attachTo: createContainer(),
      props: { onSave: originalSave },
    })

    try {
      const context = wrapper.vm.context
      context.store().document.rename('Updated callback')
      await wrapper.setProps({ onSave: updatedSave })
      await wrapper.vm.save()

      expect(wrapper.vm.context).toBe(context)
      expect(originalSave).not.toHaveBeenCalled()
      expect(updatedSave).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: 'Updated callback' }),
      )
      expect(wrapper.vm.isDirty()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('shares the supplied studio and releases the frame without disposing its document', async () => {
    const studio = createStudio()
    const ready = vi.fn()
    const wrapper = mount(PrintDesignerFrame, {
      attachTo: createContainer(),
      props: { onReady: ready, studio },
    })
    try {
      await vi.advanceTimersByTimeAsync(1300)
      expect(ready).toHaveBeenCalledWith(getDesignerContext(studio))
      const frame = wrapper.get('iframe').element as HTMLIFrameElement
      expect(getDesignerContext(studio).root?.()?.ownerDocument).toBe(
        frame.contentDocument,
      )
      studio.document.rename('Shared iframe document')
      expect(wrapper.vm.getDocument().name).toBe('Shared iframe document')
      expect(wrapper.vm.isDirty()).toBe(true)
    } finally {
      wrapper.unmount()
    }
    expect(getDesignerContext(studio).root).toBeUndefined()
    expect(studio.document.data.name).toBe('Shared iframe document')
  })
})

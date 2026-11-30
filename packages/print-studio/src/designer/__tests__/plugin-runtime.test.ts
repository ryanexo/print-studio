import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, ref } from 'vue'

import type { PluginContext } from '../plugins/plugin-context'
import type { PluginDefinition } from '../plugins/types'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { rectElement } from '../../elements/definitions/rect-element'
import { createEditorContext } from '../context/editor-context'
import { createEditorRuntime } from '../context/editor-runtime'

registerBuiltinElements()

const contexts: ReturnType<typeof createEditorRuntime>[] = []

function editor() {
  const context = createEditorContext()
  contexts.push(context)
  return context
}

function plugin(
  id: string,
  setup: PluginDefinition['setup'],
): PluginDefinition {
  return {
    manifest: {
      apiVersion: '1.0',
      id,
      permissions: ['commands', 'events', 'panels', 'document:read'],
      version: '1.0.0',
    },
    setup,
  }
}

afterEach(() => {
  for (const context of contexts.splice(0)) {
    context.dispose?.()
  }
  vi.restoreAllMocks()
})

describe('plugin runtime', () => {
  it('removes an element when its owner unloads before its preview provider', () => {
    const context = editor()
    const preview = {}
    const definition = { ...rectElement, type: 'test:scoped-element' }
    const manifest: Omit<PluginDefinition['manifest'], 'id'> = {
      apiVersion: '1.0',
      permissions: ['canvas', 'document:write'],
      version: '1.0.0',
    }
    context.use({
      manifest: { ...manifest, id: 'test:element-owner' },
      setup(api) {
        api.canvas.registerElement(definition)
      },
    })
    context.use({
      manifest: { ...manifest, id: 'test:preview-owner' },
      setup(api) {
        api.canvas.registerElementPreview(definition.type, preview)
      },
    })
    expect(context.elements.get(definition.type)?.previewComponent).toBe(
      preview,
    )

    context.plugins.dispose('test:element-owner')
    expect(context.elements.get(definition.type)).toBeUndefined()
    expect(
      context.elements
        .listCreatable()
        .some((item) => item.type === definition.type),
    ).toBe(false)
    context.plugins.dispose('test:preview-owner')
    expect(context.elements.get(definition.type)).toBeUndefined()
  })

  it('keeps command titles reactive through plugin registration and metadata access', () => {
    const context = editor()
    const title = ref('Initial title')
    let saved: PluginContext | undefined
    context.use(
      plugin('test:reactive-title', (api) => {
        saved = api
        api.commands.register({
          id: 'test.reactiveTitle',
          run() {},
          get title() {
            return title.value
          },
        })
      }),
    )
    const metadata = saved?.commands.get('test.reactiveTitle')
    const displayedTitle = computed(() => {
      return context.commands.get('test.reactiveTitle')?.title
    })

    expect(displayedTitle.value).toBe('Initial title')
    expect(metadata?.title).toBe('Initial title')
    title.value = 'Updated title'
    expect(displayedTitle.value).toBe('Updated title')
    expect(metadata?.title).toBe('Updated title')
  })

  it('rolls back partial registrations and listeners on setup failure', () => {
    const context = editor()
    const original = context.commands.get('file.save')
    const listener = vi.fn()
    expect(() =>
      context.use(
        plugin('test:rollback', (api) => {
          api.menu.add({ id: 'file.save', run() {}, title: 'Override' })
          api.events.on('document:renamed', listener)
          api.panels.register({
            component: defineComponent({}),
            icon: 'file',
            id: 'test-panel',
            title: () => 'Test',
          })
          throw new Error('setup failed')
        }),
      ),
    ).toThrow('setup failed')
    expect(context.commands.get('file.save')).toBe(original)
    expect(context.extensions.list('designer.menu')).toEqual([])
    expect(context.store().panel.definitions['test-panel']).toBeUndefined()
    context.store().document.rename('After rollback')
    expect(listener).not.toHaveBeenCalled()
    expect(context.plugins.has('test:rollback')).toBe(false)
  })

  it('revokes retained APIs and restores stacked overrides in any removal order', () => {
    const context = editor()
    const original = context.commands.get('file.save')
    let saved: PluginContext | undefined
    context.use(
      plugin('test:first', (api) => {
        saved = api
        api.commands.register({ id: 'file.save', run() {}, title: 'First' })
      }),
    )
    context.use(
      plugin('test:second', (api) => {
        api.commands.register({ id: 'file.save', run() {}, title: 'Second' })
      }),
    )
    context.plugins.disable('test:first')
    expect(() => saved?.document.getDocument()).toThrow()
    expect(context.commands.get('file.save')?.title).toBe('Second')
    context.plugins.dispose('test:second')
    expect(context.commands.get('file.save')).toBe(original)
    context.plugins.enable('test:first')
    expect(context.commands.get('file.save')?.title).toBe('First')
  })

  it('denies protected resources and host command execution without grants', async () => {
    const context = editor()
    let saved: PluginContext | undefined
    context.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:permissions',
        permissions: ['commands'],
        version: '1.0.0',
      },
      setup(api) {
        saved = api
      },
    })
    expect(saved).not.toHaveProperty('store')
    expect(saved).not.toHaveProperty('plugins')
    expect(saved).not.toHaveProperty('elements')
    expect(() => saved?.document.getDocument()).toThrow('not allowed')
    await expect(saved?.commands.execute('file.new')).rejects.toThrow(
      'cannot execute',
    )
    expect(() => saved?.commands.get('file.new')?.run(saved)).toThrow(
      'metadata',
    )
  })

  it('validates API versions, unique contribution IDs and host permission policy', () => {
    const context = editor()
    expect(() =>
      context.use(
        plugin('test:version', (api) => {
          api.extensions.contribute({
            apiVersion: '2.0',
            id: 'bad',
            point: 'designer.menu',
            value: {},
          })
        }),
      ),
    ).toThrow('Unsupported extension point API')
    expect(() =>
      context.use(
        plugin('test:duplicate', (api) => {
          api.commands.register({ id: 'test.command', run() {}, title: 'One' })
          api.commands.register({ id: 'test.command', run() {}, title: 'Two' })
        }),
      ),
    ).toThrow('Duplicate')
    expect(context.commands.has('test.command')).toBe(false)
    const restricted = createEditorRuntime({
      pluginPolicy: { permissions: ['events'] },
    })
    contexts.push(restricted)
    expect(() => restricted.use(plugin('test:denied', () => {}))).toThrow(
      'Host denied',
    )
  })

  it('requires manifests for extensions while retaining trusted host functionality', () => {
    const restricted = createEditorRuntime({
      pluginPolicy: { permissions: ['events'] },
    })
    contexts.push(restricted)
    expect(restricted.commands.has('document.rename')).toBe(true)
    expect(() =>
      restricted.use({ name: 'builtin:untrusted', setup() {} }),
    ).toThrow('Plugins require a manifest')
    restricted.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:restricted',
        permissions: ['events'],
        version: '1.0.0',
      },
      setup() {},
    })
    expect(restricted.plugins.status('test:restricted')).toBe('enabled')
  })

  it.each(['install', 'use', 'useScoped'] as const)(
    'rejects missing manifests before reusing an installed plugin through %s',
    (method) => {
      const context = editor()
      const definition = plugin('test:installed', () => {})
      context.use(definition)

      expect(() =>
        context.plugins[method]({ name: definition.manifest.id, setup() {} }),
      ).toThrow('Plugins require a manifest')
      expect(() =>
        context.plugins[method](
          Object.assign(
            { name: definition.manifest.id, setup() {} },
            {
              manifest: undefined,
            },
          ),
        ),
      ).toThrow('Plugins require a manifest')
      expect(context.plugins.status(definition.manifest.id)).toBe('enabled')
    },
  )

  it('checks dependencies and prevents removal while required', () => {
    const context = editor()
    const dependency = plugin('test:dependency', () => {})
    const dependent = plugin('test:dependent', () => {})
    dependent.manifest.dependencies = [
      { id: 'test:dependency', version: '1.0.0' },
    ]
    expect(() => context.use(dependent)).toThrow('requires test:dependency')
    context.use(dependency)
    context.use(dependent)
    expect(() => context.plugins.disable('test:dependency')).toThrow(
      'required by',
    )
    context.plugins.dispose('test:dependent')
    expect(context.plugins.disable('test:dependency')).toBe(true)
    expect(() => context.use(dependent)).toThrow('disabled')
  })

  it('loads on demand, deduplicates concurrent activation and validates loaded manifests', async () => {
    const context = editor()
    const definition = plugin('test:lazy', (api) => {
      api.commands.register({ id: 'test.lazy', run() {}, title: 'Lazy' })
    })
    const loader = vi.fn(async () => {
      return { default: definition }
    })
    context.plugins.install({ load: loader, manifest: definition.manifest })
    expect(loader).not.toHaveBeenCalled()
    await Promise.all([
      context.plugins.enable('test:lazy'),
      context.plugins.enable('test:lazy'),
    ])
    expect(loader).toHaveBeenCalledOnce()
    expect(context.plugins.status('test:lazy')).toBe('enabled')
    await expect(
      context.plugins.load({
        load: loader,
        manifest: { ...definition.manifest, id: 'test:mismatch' },
      }),
    ).rejects.toThrow('manifest differs')
  })

  it('cancels activation when unloaded during asynchronous setup', async () => {
    const context = editor()
    let resolve: () => void = () => {}
    const wait = new Promise<void>((done) => {
      resolve = done
    })
    const cleanup = vi.fn()
    const result = context.use(
      plugin('test:async', async (api) => {
        api.commands.register({
          id: 'test.pending',
          run() {},
          title: 'Pending',
        })
        await wait
        return cleanup
      }),
    )
    context.plugins.dispose('test:async')
    resolve()
    await result
    expect(cleanup).toHaveBeenCalledOnce()
    expect(context.commands.has('test.pending')).toBe(false)
    expect(context.plugins.status('test:async')).toBe('missing')
  })

  it('keeps other plugin event handlers running when one throws', () => {
    const context = editor()
    const capture = vi.spyOn(context.errors, 'capture')
    const listener = vi.fn()
    context.use(
      plugin('test:failing-event', (api) => {
        api.events.on('document:renamed', () => {
          throw new Error('handler failed')
        })
      }),
    )
    context.use(
      plugin('test:healthy-event', (api) => {
        api.events.on('document:renamed', listener)
      }),
    )
    context.store().document.rename('Name')
    expect(listener).toHaveBeenCalledOnce()
    expect(capture).toHaveBeenCalled()
  })

  it('keeps manifest-scoped execution after the caller mutates its declaration', () => {
    const context = editor()
    let captured: PluginContext | undefined
    const definition = plugin('test:stable-declaration', (api) => {
      captured = api
    })
    context.plugins.install(definition)
    Reflect.deleteProperty(definition, 'manifest')
    context.plugins.enable('test:stable-declaration')
    expect(captured).not.toHaveProperty('store')
  })
})

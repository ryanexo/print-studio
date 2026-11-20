import type { Component } from 'vue'

import { cloneDeep } from 'es-toolkit'

import type { DesignerEventMap, TypedEventBus } from '@/core/events'
import type { PrintDocument } from '@/core/types'
import type { PreferenceStorage } from '@/designer-types'
import type { CommandDefinition } from '@/designer/commands/types'
import type { EditorContext } from '@/designer/context/editor-context'
import type { PanelDefinition } from '@/designer/stores/panel-store'
import type { TemplateLibraryProvider } from '@/designer/template-library/types'
import type { PluginGuideTarget } from '@/designer/tutorials/guide-registry'
import type { PluginLocale } from '@/locales/plugin-locales'

import { deserializeDocument } from '@/core/document-model'
import { downloadBlob } from '@/designer/services/file-service'
import { registerPluginLocale } from '@/locales/plugin-locales'

import type { ExtensionContribution, ExtensionKind } from './extension-points'
import type { PluginCanvas } from './plugin-canvas'
import type { PluginScope } from './plugin-scope'
import type { PluginDisposer, PluginManifest, PluginPermission } from './types'

import { createPluginCanvas } from './plugin-canvas'

export type PluginCommand = Omit<CommandDefinition, 'run'> & {
  run(context: PluginContext, ...args: unknown[]): unknown
}

export interface PluginView {
  component: Component
  props?: Record<string, unknown>
}

export type PluginToolHint = () => string | undefined

export interface PluginContext {
  readonly apiVersion: '1.0'
  readonly canvas: PluginCanvas
  readonly commands: {
    execute(id: string, ...args: unknown[]): Promise<boolean>
    get(id: string): PluginCommand | undefined
    register(definition: PluginCommand): PluginDisposer
    registerScoped(definitions: PluginCommand[]): PluginDisposer
  }
  readonly data: {
    provide(point: string, id: string, value: unknown): PluginDisposer
  }
  readonly document: {
    getDocument(): PrintDocument
    getPersistentDocument(): PrintDocument
    load(document: PrintDocument): void
    normalize(document: PrintDocument): ReturnType<typeof deserializeDocument>
    suspendPersistence(): PluginDisposer
  }
  readonly errors: Pick<EditorContext['errors'], 'capture'>
  readonly events: { on: TypedEventBus<DesignerEventMap>['on'] }
  readonly extensions: {
    contribute<T>(contribution: ExtensionContribution<T>): PluginDisposer
  }
  readonly hooks: {
    on: TypedEventBus<DesignerEventMap>['on']
  }
  readonly locales: { register(resource: PluginLocale): PluginDisposer }
  readonly menu: { add(definition: PluginCommand): PluginDisposer }
  onDispose(dispose: PluginDisposer): PluginDisposer
  readonly output: { download(filename: string, blob: Blob): void }
  readonly overrides: { command(definition: PluginCommand): PluginDisposer }
  readonly panels: { register(definition: PanelDefinition): PluginDisposer }
  readonly pluginId: string
  readonly preferences: { register(storage: PreferenceStorage): PluginDisposer }
  readonly rendering: Pick<
    ReturnType<EditorContext['store']>['rendering'],
    'runExternal'
  > & {
    readonly active: boolean
  }
  readonly signal: AbortSignal
  readonly slots: {
    add(point: string, id: string, view: PluginView): PluginDisposer
  }
  readonly tabs: { register(definition: PanelDefinition): PluginDisposer }
  readonly templateLibrary: {
    register(provider: TemplateLibraryProvider): PluginDisposer
  }
  readonly tools: { register(definition: PluginCommand): PluginDisposer }
  readonly ui: Pick<
    ReturnType<EditorContext['store']>['ui'],
    'completeExportDialog' | 'finishExportDialog' | 'openExportDialog' | 'toast'
  > & {
    readonly exportDialog: boolean
  }
}

export const HOST_POINTS = {
  command: 'designer.commands',
  menu: 'designer.menu',
  override: 'designer.commands.override',
  panel: 'designer.panels',
  tab: 'designer.tabs',
  tool: 'designer.tools',
} as const

export function installHostExtensionPoints(host: EditorContext): void {
  const commandValidator = (value: unknown): value is PluginCommand => {
    return (
      typeof value === 'object' &&
      value !== null &&
      'id' in value &&
      typeof value.id === 'string' &&
      !!value.id &&
      'title' in value &&
      typeof value.title === 'string' &&
      'run' in value &&
      typeof value.run === 'function'
    )
  }
  for (const [name, id] of Object.entries(HOST_POINTS)) {
    if (name === 'panel' || name === 'tab') {
      host.extensions.define<PanelDefinition>({
        apiVersion: '1.0',
        id,
        kind: 'tab',
        mount: (value) => host.store().panel.register(value),
        permission: 'panels',
        validate: (value): value is PanelDefinition => {
          return (
            typeof value === 'object' &&
            value !== null &&
            'id' in value &&
            typeof value.id === 'string' &&
            'component' in value &&
            !!value.component &&
            'title' in value &&
            typeof value.title === 'function'
          )
        },
      })
    } else {
      host.extensions.define<PluginCommand>({
        apiVersion: '1.0',
        id,
        kind: commandKind(name),
        mount: (value, owner) =>
          host.commands.registerScoped([
            {
              ...value,
              run: (_host, ...args) => {
                owner.signal.throwIfAborted()
                return value.run(owner.context, ...cloneDeep(args))
              },
              get title() {
                return value.title
              },
            },
          ]),
        permission: 'commands',
        validate: commandValidator,
      })
    }
  }
  host.extensions.define<PluginToolHint>({
    apiVersion: '1.0',
    id: 'designer.tool.hint',
    kind: 'override',
    permission: 'panels',
    validate: (value): value is PluginToolHint => typeof value === 'function',
  })
  host.extensions.define<PluginGuideTarget>({
    apiVersion: '1.0',
    id: 'designer.guide.target',
    kind: 'hook',
    mount: (value) => {
      const ensureMounted = value.ensureMounted
      const ensureVisible = value.ensureVisible
      const getElement = value.getElement
      const waitForElement = value.waitForElement
      return host.guides.register({
        ...value,
        ensureMounted: ensureMounted
          ? ({ params, root, signal }) =>
              ensureMounted({ params, root, signal })
          : undefined,
        ensureVisible: ensureVisible
          ? ({ params, root, signal }) =>
              ensureVisible({ params, root, signal })
          : undefined,
        getElement: getElement
          ? ({ params, root, signal }) =>
              getElement({ params, root, signal }) ?? null
          : undefined,
        waitForElement: waitForElement
          ? ({ params, root, signal }) =>
              waitForElement({ params, root, signal })
          : undefined,
      })
    },
    permission: 'panels',
    validate: (value): value is PluginGuideTarget => {
      return (
        typeof value === 'object' &&
        value !== null &&
        'id' in value &&
        typeof value.id === 'string' &&
        !!value.id &&
        (('getElement' in value && typeof value.getElement === 'function') ||
          ('selector' in value && typeof value.selector === 'string'))
      )
    },
  })
  for (const id of ['designer.shell.before', 'designer.shell.after']) {
    host.extensions.define<PluginView>({
      apiVersion: '1.0',
      id,
      kind: 'slot',
      permission: 'panels',
      validate: (value): value is PluginView => {
        return (
          typeof value === 'object' &&
          value !== null &&
          'component' in value &&
          !!value.component
        )
      },
    })
  }
}

function commandKind(name: string): ExtensionKind {
  if (name === 'menu') {
    return 'menu'
  }
  return name === 'override' ? 'override' : 'button'
}

export function createPluginContext(
  host: EditorContext,
  manifest: PluginManifest,
  scope: PluginScope,
): PluginContext {
  const permissions = new Set(manifest.permissions ?? [])
  const assert = (permission?: PluginPermission): void => {
    scope.assertActive()
    if (permission && !permissions.has(permission)) {
      throw new Error(
        `Plugin ${manifest.id} is not allowed to access ${permission}`,
      )
    }
  }
  const contribute = <T>(
    contribution: ExtensionContribution<T>,
  ): PluginDisposer => {
    const point = host.extensions.describe(contribution.point)
    assert(point.permission)
    return scope.track(
      host.extensions.contribute(
        { context, pluginId: manifest.id, signal: scope.controller.signal },
        contribution,
      ),
    )
  }
  const registerCommand = (
    point: string,
    definition: PluginCommand,
  ): PluginDisposer => {
    assert('commands')
    const run = definition.run
    const command: PluginCommand = {
      ...definition,
      run: (_context, ...args) => {
        scope.assertActive()
        return run(context, ...cloneDeep(args))
      },
      get title() {
        return definition.title
      },
    }
    return contribute({
      apiVersion: '1.0',
      id: `${point}:${definition.id}`,
      point,
      value: command,
    })
  }
  const on = ((
    event: '*' | keyof DesignerEventMap,
    handler: (...args: never[]) => void,
  ) => {
    assert('events')
    const safeHandler = (...args: unknown[]) => {
      try {
        const result: unknown = Reflect.apply(
          handler,
          undefined,
          cloneDeep(args),
        )
        if (result && typeof result === 'object' && 'then' in result) {
          void Promise.resolve(result).catch((error: unknown) => {
            void host.errors.capture(error, {
              metadata: { pluginId: manifest.id },
              source: 'plugin.event',
            })
          })
        }
      } catch (error) {
        void host.errors.capture(error, {
          metadata: { pluginId: manifest.id },
          source: 'plugin.event',
        })
      }
    }
    return scope.track(host.events.on(event as never, safeHandler))
  }) as TypedEventBus<DesignerEventMap>['on']
  const registerPanel = (definition: PanelDefinition): PluginDisposer => {
    return contribute({
      apiVersion: '1.0',
      id: definition.id,
      point: HOST_POINTS.panel,
      value: definition,
    })
  }
  const context: PluginContext = {
    apiVersion: '1.0',
    canvas: createPluginCanvas(host, scope, assert),
    commands: {
      execute: async (id, ...args) => {
        assert('commands')
        const ownCommand = Object.values(HOST_POINTS).some((point) => {
          return host.extensions.list(point).some((entry) => {
            return (
              entry.pluginId === manifest.id &&
              typeof entry.value === 'object' &&
              entry.value !== null &&
              'id' in entry.value &&
              entry.value.id === id
            )
          })
        })
        if (!ownCommand && !manifest.commands?.includes(id)) {
          throw new Error(
            `Plugin ${manifest.id} cannot execute host command ${id}`,
          )
        }
        return host.commands.execute(id, ...cloneDeep(args))
      },
      get(id) {
        assert('commands')
        const original = host.commands.get(id)
        if (!original) {
          return undefined
        }
        return {
          ...original,
          run: () => {
            throw new Error(
              'Command metadata cannot execute host behavior; use commands.execute',
            )
          },
          get title() {
            return original.title
          },
        }
      },
      register: (definition) =>
        registerCommand(HOST_POINTS.command, definition),
      registerScoped(definitions) {
        const releases = definitions.map((definition) =>
          registerCommand(HOST_POINTS.command, definition),
        )
        return () => {
          for (const release of releases.reverse()) {
            release()
          }
        }
      },
    },
    data: {
      provide: (point, id, value) =>
        contribute({ apiVersion: '1.0', id, point, value: cloneDeep(value) }),
    },
    document: {
      getDocument() {
        assert('document:read')
        return host.store().document.getDocument()
      },
      getPersistentDocument() {
        assert('document:read')
        return host.store().document.getPersistentDocument()
      },
      load(document) {
        assert('document:write')
        host.store().document.load(cloneDeep(document))
      },
      normalize(document) {
        assert('document:read')
        return deserializeDocument(cloneDeep(document), host.elements)
      },
      suspendPersistence() {
        assert('document:write')
        return scope.track(host.store().document.suspendPersistence())
      },
    },
    errors: {
      capture: (...args) => {
        scope.assertActive()
        return host.errors.capture(...args)
      },
    },
    events: { on },
    extensions: { contribute },
    hooks: { on },
    locales: {
      register(resource) {
        assert('locales')
        if (resource.id !== manifest.id) {
          throw new Error('Plugin locale ID must match the plugin manifest')
        }
        return scope.track(registerPluginLocale(resource))
      },
    },
    menu: {
      add: (definition) => registerCommand(HOST_POINTS.menu, definition),
    },
    onDispose: (dispose) => scope.track(dispose),
    output: {
      download(filename, blob) {
        assert('ui')
        downloadBlob(filename, blob)
      },
    },
    overrides: {
      command: (definition) =>
        registerCommand(HOST_POINTS.override, definition),
    },
    panels: { register: registerPanel },
    pluginId: manifest.id,
    preferences: {
      register(storage) {
        assert('preferences')
        const release = scope.track(host.preferences.register(storage))
        host.store().view.restorePreferences()
        host.store().panel.restorePreferences()
        host.store().ui.restorePreferences()
        return release
      },
    },
    rendering: {
      get active() {
        assert('rendering')
        return host.store().rendering.active
      },
      runExternal: (...args) => {
        assert('rendering')
        return host.store().rendering.runExternal(...args)
      },
    },
    signal: scope.controller.signal,
    slots: {
      add: (point, id, value) =>
        contribute({ apiVersion: '1.0', id, point, value }),
    },
    tabs: {
      register: (definition) =>
        contribute({
          apiVersion: '1.0',
          id: definition.id,
          point: HOST_POINTS.tab,
          value: definition,
        }),
    },
    templateLibrary: {
      register(provider) {
        assert('templates')
        return scope.track(host.templateLibrary.register(provider))
      },
    },
    tools: {
      register: (definition) => registerCommand(HOST_POINTS.tool, definition),
    },
    ui: {
      completeExportDialog: () => {
        assert('ui')
        host.store().ui.completeExportDialog()
      },
      get exportDialog() {
        assert('ui')
        return !!host.store().ui.exportDialog
      },
      finishExportDialog: () => {
        if (scope.controller.signal.aborted) {
          return
        }
        assert('ui')
        host.store().ui.finishExportDialog()
      },
      openExportDialog: (...args) => {
        assert('ui')
        host.store().ui.openExportDialog(...args)
      },
      toast: (...args) => {
        assert('ui')
        host.store().ui.toast(...args)
      },
    },
  }
  for (const value of Object.values(context)) {
    if (
      typeof value === 'object' &&
      value !== null &&
      value !== context.signal
    ) {
      Object.freeze(value)
    }
  }
  return Object.freeze(context)
}

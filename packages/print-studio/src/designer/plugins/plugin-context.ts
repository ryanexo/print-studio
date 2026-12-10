import { cloneDeep } from 'es-toolkit'

import type { DesignerEventMap, TypedEventBus } from '../../core/events'
import type { PrintTarget } from '../../runtime/print-target'
import type { EditorContext } from '../context/editor-context'
import type { PluginGuideTarget } from '../tutorials/guide-registry'
import type { ExtensionContribution, ExtensionKind } from './extension-contract'
import type {
  PluginCommand,
  PluginContext,
  PluginToolHint,
} from './plugin-contract'
import type { PluginScope } from './plugin-scope'
import type { PluginDisposer, PluginManifest, PluginPermission } from './types'

import { deserializeDocument } from '../../core/document-model'
import { registerPluginLocale } from '../../locales/plugin-locales'
import {
  isPrintTarget,
  PRINT_TARGET_POINT,
  validatePrintTargets,
} from '../../runtime/print-target'
import { downloadBlob } from '../services/file-service'
import { createPluginCanvas } from './plugin-canvas'

/** 宿主内置扩展点 ID：命令、菜单、覆盖与工具按钮。 */
export const HOST_POINTS = {
  /** 命令按钮扩展点。 */
  command: 'designer.commands',
  /** 菜单项扩展点。 */
  menu: 'designer.menu',
  /** 命令覆盖扩展点。 */
  override: 'designer.commands.override',
  /** 工具按钮扩展点。 */
  tool: 'designer.tools',
} as const

/** 向宿主登记插件可投稿的内置扩展点（命令、工具提示、教程目标及打印目标）。 */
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
  host.extensions.define<PrintTarget>({
    apiVersion: '1.0',
    id: PRINT_TARGET_POINT,
    kind: 'data',
    mount(target) {
      validatePrintTargets([
        ...host.extensions
          .list<PrintTarget>(PRINT_TARGET_POINT)
          .map((entry) => entry.value),
        target,
      ])
      return () => {}
    },
    permission: 'printing',
    validate: isPrintTarget,
  })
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
}

function commandKind(name: string): ExtensionKind {
  if (name === 'menu') {
    return 'menu'
  }
  return name === 'override' ? 'override' : 'button'
}

/**
 * 为插件创建受权限约束的上下文：各能力按清单 `permissions` 校验放行，
 * 注册产出统一纳入插件作用域，插件停用或卸载时自动释放。
 *
 * @param host - 编辑器宿主上下文。
 * @param manifest - 插件清单。
 * @param scope - 插件作用域。
 * @returns 冻结的插件上下文。
 */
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

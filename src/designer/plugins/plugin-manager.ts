import type { EditorContext } from '@/designer/context/editor-context'

import type {
  DesignerPlugin,
  DesignerPluginFactory,
  LazyPlugin,
  PluginDefinition,
  PluginDisposer,
  PluginInput,
  PluginManifest,
  PluginPermission,
  PluginStatus,
} from './types'

import {
  createPluginContext,
  installHostExtensionPoints,
} from './plugin-context'
import { PluginScope } from './plugin-scope'

interface PluginRecord {
  definition?: PluginInput
  loader?: LazyPlugin['load']
  readonly manifest: PluginManifest
  pending?: Promise<void>
  scope?: PluginScope
  status: PluginStatus
}

export interface PluginPolicy {
  allowLegacy?: boolean
  /** 宿主授予插件的最大权限；未声明权限的旧插件仍为受信任兼容入口。 */
  permissions?: readonly PluginPermission[]
}

function isPromise<T>(value: Promise<T> | T): value is Promise<T> {
  return !!value && typeof value === 'object' && 'then' in value
}

function manifestOf(plugin: PluginInput): PluginManifest {
  if ('manifest' in plugin && plugin.manifest) {
    return plugin.manifest
  }
  return {
    apiVersion: '1.0',
    id:
      typeof plugin === 'function'
        ? plugin.name
        : (plugin as DesignerPlugin).name,
    permissions:
      typeof plugin === 'function'
        ? ['commands', 'events', 'panels', 'templates']
        : [],
    version: '1.0.0',
  }
}

export class PluginManager {
  #closed = false
  #hostPlugins = new WeakSet<DesignerPlugin>()
  #installed = new Map<string, PluginRecord>()
  #pointsInstalled = false

  constructor(
    private readonly getContext: () => EditorContext,
    private readonly policy: PluginPolicy = {},
  ) {}

  close(): void {
    this.#closed = true
    this.disposeAll()
  }

  disable(id: string): boolean {
    const record = this.#installed.get(id)
    if (!record || record.status === 'disabled') {
      return false
    }
    this.assertNoDependents(id)
    this.deactivate(record)
    return true
  }

  dispose(id: string): boolean {
    const record = this.#installed.get(id)
    if (!record) {
      return false
    }
    this.assertNoDependents(id)
    this.deactivate(record)
    this.#installed.delete(id)
    this.getContext().store().plugin.remove(id)
    return true
  }

  disposeAll(): void {
    for (const [id, record] of [...this.#installed].reverse()) {
      this.deactivate(record)
      this.#installed.delete(id)
      this.getContext().store().plugin.remove(id)
    }
  }

  enable(id: string): Promise<void> | void {
    const record = this.require(id)
    if (record.status === 'enabled') {
      return
    }
    if (record.pending) {
      return record.pending
    }
    if (record.status === 'enabling' || record.status === 'disabling') {
      throw new Error(`Plugin lifecycle is busy: ${id}`)
    }
    try {
      this.checkDependencies(record, [])
    } catch (error) {
      this.fail(record, error)
      throw error
    }
    if (!record.definition) {
      this.setStatus(record, 'loading')
      const loading = new PluginScope((error) => this.report(record, error))
      record.scope = loading
      const pending = this.loadDefinition(record)
        .then(() => {
          if (
            this.#installed.get(id) !== record ||
            this.#closed ||
            loading.controller.signal.aborted
          ) {
            return
          }
          return this.activate(record)
        })
        .catch((error: unknown) => {
          this.fail(record, error)
          throw error
        })
        .finally(() => {
          record.pending = undefined
        })
      record.pending = pending
      return pending
    }
    const result = this.activate(record)
    if (isPromise(result)) {
      record.pending = result.finally(() => {
        record.pending = undefined
      })
      return record.pending
    }
  }

  has(id: string): boolean {
    return this.#installed.has(id)
  }

  install(plugin: LazyPlugin | PluginInput): string {
    if (this.#closed) {
      throw new Error('Plugin manager has been disposed')
    }
    const manifest = manifestOf(plugin as PluginInput)
    this.validate(manifest)
    if (this.#installed.has(manifest.id)) {
      return manifest.id
    }
    const record: PluginRecord = {
      manifest: Object.freeze({
        ...manifest,
        commands: manifest.commands ? [...manifest.commands] : [],
        dependencies: manifest.dependencies?.map((dependency) => {
          return Object.freeze({ ...dependency })
        }),
        permissions: manifest.permissions ? [...manifest.permissions] : [],
      }),
      status: 'installed',
    }
    if ('load' in plugin) {
      record.loader = plugin.load
    } else {
      if (
        typeof plugin !== 'function' &&
        !('manifest' in plugin) &&
        !this.#hostPlugins.has(plugin) &&
        this.policy.allowLegacy === false
      ) {
        throw new Error('Legacy plugins are disabled by the host')
      }
      if (typeof plugin === 'function') {
        record.definition = plugin
      } else if ('manifest' in plugin) {
        record.definition = { manifest: record.manifest, setup: plugin.setup }
      } else {
        record.definition = { name: plugin.name, setup: plugin.setup }
      }
    }
    this.#installed.set(manifest.id, record)
    this.getContext().store().plugin.add(manifest.id)
    this.setStatus(record, 'installed')
    return manifest.id
  }

  list(): string[] {
    return [...this.#installed.keys()]
  }

  async load(plugin: LazyPlugin): Promise<void> {
    const id = this.install(plugin)
    await this.enable(id)
  }

  status(id: string): 'missing' | PluginStatus {
    return this.#installed.get(id)?.status ?? 'missing'
  }

  /** 仅宿主装配层使用；不暴露给 Plugin Context。 */
  trustHostPlugin(plugin: DesignerPlugin): void {
    this.#hostPlugins.add(plugin)
  }

  uninstall(id: string): boolean {
    return this.dispose(id)
  }

  use(plugin: DesignerPlugin): void
  use(plugin: PluginDefinition): Promise<void> | void
  use(plugin: PluginInput): Promise<void> | void
  use<Options>(
    factory: DesignerPluginFactory<Options>,
    options?: Options,
  ): Promise<void> | void
  use<Options>(
    extension: DesignerPluginFactory<Options> | PluginInput,
    options?: Options,
  ): Promise<void> | void {
    const plugin =
      'createPlugin' in extension ? extension.createPlugin(options) : extension
    const id = manifestOf(plugin).id
    if (this.has(id)) {
      return this.enable(id)
    }
    this.install(plugin)
    const installed = this.#installed.get(id)
    try {
      const result = this.enable(id)
      if (isPromise(result)) {
        return result.catch((error: unknown) => {
          this.removeFailedInstallation(id, installed)
          throw error
        })
      }
    } catch (error) {
      this.removeFailedInstallation(id, installed)
      throw error
    }
  }

  useScoped(plugin: DesignerPlugin): PluginDisposer
  useScoped(plugin: PluginInput): PluginDisposer | Promise<PluginDisposer>
  useScoped(plugin: PluginInput): PluginDisposer | Promise<PluginDisposer> {
    const id = manifestOf(plugin).id
    if (this.has(id)) {
      return () => {}
    }
    const result = this.use(plugin)
    const record = this.#installed.get(id)
    const release = () => {
      if (this.#installed.get(id) === record) {
        this.dispose(id)
      }
    }
    return isPromise(result) ? result.then(() => release) : release
  }

  private activate(record: PluginRecord): Promise<void> | void {
    this.checkDependencies(record, [])
    if (!this.#pointsInstalled) {
      installHostExtensionPoints(this.getContext())
      this.#pointsInstalled = true
    }
    this.setStatus(record, 'enabling')
    const scope = new PluginScope((error) => this.report(record, error))
    record.scope = scope
    const finish = (dispose: PluginDisposer | void): void => {
      if (dispose) {
        scope.track(dispose)
      }
      if (
        scope.controller.signal.aborted ||
        this.#installed.get(record.manifest.id) !== record
      ) {
        return
      }
      this.setStatus(record, 'enabled')
    }
    try {
      const definition = record.definition
      if (!definition) {
        throw new Error(`Plugin was not loaded: ${record.manifest.id}`)
      }
      let result: PluginDisposer | Promise<PluginDisposer | void> | void
      if (typeof definition === 'function') {
        result = definition(
          createPluginContext(this.getContext(), record.manifest, scope),
        )
      } else if ('manifest' in definition) {
        result = definition.setup(
          createPluginContext(this.getContext(), record.manifest, scope),
        )
      } else {
        result = definition.setup(this.createLegacyContext(scope))
      }
      if (isPromise(result)) {
        return result.then(finish).catch((error: unknown) => {
          this.fail(record, error)
          throw error
        })
      }
      finish(result)
    } catch (error) {
      this.fail(record, error)
      throw error
    }
  }

  private assertNoDependents(id: string): void {
    for (const record of this.#installed.values()) {
      if (
        (record.status === 'enabled' ||
          record.status === 'enabling' ||
          record.status === 'loading') &&
        record.manifest.dependencies?.some(
          (dependency) => dependency.id === id && !dependency.optional,
        )
      ) {
        throw new Error(`Plugin ${id} is required by ${record.manifest.id}`)
      }
    }
  }

  private checkDependencies(record: PluginRecord, path: string[]): void {
    if (path.includes(record.manifest.id)) {
      throw new Error(
        `Plugin dependency cycle: ${[...path, record.manifest.id].join(' -> ')}`,
      )
    }
    for (const dependency of record.manifest.dependencies ?? []) {
      const installed = this.#installed.get(dependency.id)
      if (!installed && dependency.optional) {
        continue
      }
      if (!installed) {
        throw new Error(
          `Plugin ${record.manifest.id} requires ${dependency.id}`,
        )
      }
      this.checkDependencies(installed, [...path, record.manifest.id])
      if (
        dependency.version &&
        installed.manifest.version !== dependency.version
      ) {
        throw new Error(
          `Plugin ${dependency.id} requires version ${dependency.version}`,
        )
      }
      if (installed.status !== 'enabled') {
        throw new Error(`Plugin dependency is disabled: ${dependency.id}`)
      }
    }
  }

  private createLegacyContext(scope: PluginScope): EditorContext {
    const host = this.getContext()
    const commands = new Proxy(host.commands, {
      get(target, key) {
        if (key === 'register') {
          return (definition: Parameters<typeof target.register>[0]) => {
            scope.track(target.registerScoped([definition]))
          }
        }
        if (key === 'registerAll' || key === 'registerScoped') {
          return (definitions: Parameters<typeof target.registerAll>[0]) =>
            scope.track(target.registerScoped(definitions))
        }
        const value: unknown = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const events = new Proxy(host.events, {
      get(target, key) {
        if (key === 'on') {
          return (...args: Parameters<typeof target.on>) =>
            scope.track(target.on(...args))
        }
        const value: unknown = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const templateLibrary = new Proxy(host.templateLibrary, {
      get(target, key) {
        if (key === 'register') {
          return (provider: Parameters<typeof target.register>[0]) =>
            scope.track(target.register(provider))
        }
        const value: unknown = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    return new Proxy(host, {
      get(target, key) {
        if (key === 'commands') {
          return commands
        }
        if (key === 'events') {
          return events
        }
        if (key === 'templateLibrary') {
          return templateLibrary
        }
        return Reflect.get(target, key)
      },
    })
  }

  private deactivate(record: PluginRecord): void {
    this.setStatus(record, 'disabling')
    record.scope?.dispose()
    record.scope = undefined
    this.setStatus(record, 'disabled')
  }

  private fail(record: PluginRecord, error: unknown): void {
    record.scope?.dispose()
    record.scope = undefined
    if (
      this.#installed.get(record.manifest.id) === record &&
      record.status !== 'disabled'
    ) {
      this.setStatus(record, 'failed')
    }
    this.report(record, error)
  }

  private async loadDefinition(record: PluginRecord): Promise<void> {
    if (!record.loader) {
      throw new Error(`No loader for plugin: ${record.manifest.id}`)
    }
    const module = await record.loader()
    const definition = 'default' in module ? module.default : module
    this.validate(definition.manifest)
    const loaded = definition.manifest
    if (
      loaded.id !== record.manifest.id ||
      loaded.version !== record.manifest.version ||
      loaded.apiVersion !== record.manifest.apiVersion ||
      JSON.stringify([...(loaded.permissions ?? [])].sort()) !==
        JSON.stringify([...(record.manifest.permissions ?? [])].sort()) ||
      JSON.stringify(loaded.dependencies ?? []) !==
        JSON.stringify(record.manifest.dependencies ?? []) ||
      JSON.stringify([...(loaded.commands ?? [])].sort()) !==
        JSON.stringify([...(record.manifest.commands ?? [])].sort())
    ) {
      throw new Error(
        `Loaded plugin manifest differs from declaration: ${record.manifest.id}`,
      )
    }
    record.definition = { manifest: record.manifest, setup: definition.setup }
  }

  private removeFailedInstallation(
    id: string,
    record: PluginRecord | undefined,
  ): void {
    if (this.#installed.get(id) !== record) {
      return
    }
    this.#installed.delete(id)
    this.getContext().store().plugin.remove(id)
  }

  private report(record: PluginRecord, error: unknown): void {
    void this.getContext().errors.capture(error, {
      metadata: { pluginId: record.manifest.id },
      source: 'plugin',
    })
  }

  private require(id: string): PluginRecord {
    const record = this.#installed.get(id)
    if (!record || this.#closed) {
      throw new Error(`Plugin is not installed: ${id}`)
    }
    return record
  }

  private setStatus(record: PluginRecord, status: PluginStatus): void {
    record.status = status
    try {
      this.getContext().store().plugin.transition(record.manifest.id, status)
    } catch (error) {
      this.report(record, error)
    }
  }

  private validate(manifest: PluginManifest): void {
    if (!manifest.id || !/^[a-zA-Z0-9][\w.:-]*$/.test(manifest.id)) {
      throw new Error('Plugin requires a unique stable ID')
    }
    if (
      manifest.apiVersion !== '1.0' ||
      !/^\d+\.\d+\.\d+$/.test(manifest.version)
    ) {
      throw new Error(`Unsupported plugin API or version: ${manifest.id}`)
    }
    if (this.policy.permissions) {
      for (const permission of manifest.permissions ?? []) {
        if (!this.policy.permissions.includes(permission)) {
          throw new Error(
            `Host denied permission ${permission} for ${manifest.id}`,
          )
        }
      }
    }
  }
}

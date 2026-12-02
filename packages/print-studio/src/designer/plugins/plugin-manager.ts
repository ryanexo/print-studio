import type { EditorContext } from '../context/editor-context'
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

/** 插件在管理器中的登记记录：清单、定义或加载器、作用域与当前状态。 */
interface PluginRecord {
  /** 已就绪的插件定义；懒加载插件在首次启用加载成功后填充。 */
  definition?: PluginInput
  /** 懒加载插件的定义加载函数。 */
  loader?: LazyPlugin['load']
  /** 插件清单（安装时冻结）。 */
  readonly manifest: PluginManifest
  /** 进行中的启用 Promise；并发 `enable` 复用同一 Promise。 */
  pending?: Promise<void>
  /** 插件作用域；启用时创建，停用或失败时释放。 */
  scope?: PluginScope
  /** 当前生命周期状态。 */
  status: PluginStatus
}

/** 宿主对业务插件的约束策略。 */
export interface PluginPolicy {
  /** 宿主授予业务插件的最大权限；清单声明超集时安装失败。 */
  permissions?: readonly PluginPermission[]
}

function isPromise<T>(value: Promise<T> | T): value is Promise<T> {
  return !!value && typeof value === 'object' && 'then' in value
}

/**
 * 插件管理器：负责插件的安装、启用、停用与卸载全生命周期。
 *
 * 设计器实例经 `studio.plugins` 暴露管理器；宿主策略 {@link PluginPolicy}
 * 约束业务插件可声明的权限上限。业务插件须携带 {@link PluginManifest}，
 * 内置插件经 `trustHostPlugin` 登记后安装。
 *
 * @example
 * ```ts
 * const studio = createDesigner({})
 * await studio.use(myPlugin) // 安装并启用
 * studio.plugins.status('my-company:order-tools') // 'enabled'
 * studio.plugins.dispose('my-company:order-tools') // 卸载
 * ```
 */
export class PluginManager {
  #closed = false
  #hostPlugins = new WeakSet<DesignerPlugin>()
  #installed = new Map<string, PluginRecord>()
  #pointsInstalled = false

  constructor(
    private readonly getContext: () => EditorContext,
    private readonly policy: PluginPolicy = {},
  ) {}

  /** 关闭管理器并卸载全部插件；之后 `install` 抛错。 */
  close(): void {
    this.#closed = true
    this.disposeAll()
  }

  /** 停用插件并执行其清理函数；插件被其他启用中的插件依赖时抛错。返回是否执行了停用。 */
  disable(id: string): boolean {
    const record = this.#installed.get(id)
    if (!record || record.status === 'disabled') {
      return false
    }
    this.assertNoDependents(id)
    this.deactivate(record)
    return true
  }

  /** 卸载插件：停用并移除记录；插件被其他启用中的插件依赖时抛错。 */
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

  /** 按安装逆序卸载全部插件。 */
  disposeAll(): void {
    for (const [id, record] of [...this.#installed].reverse()) {
      this.deactivate(record)
      this.#installed.delete(id)
      this.getContext().store().plugin.remove(id)
    }
  }

  /**
   * 启用插件：懒加载插件先加载定义并校验清单一致性，再执行 `setup`。
   *
   * 依赖未安装或未启用时将插件标记为 `failed` 并抛错。异步加载或异步 `setup`
   * 期间返回进行中的 Promise。
   */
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

  /** 插件是否已安装。 */
  has(id: string): boolean {
    return this.#installed.has(id)
  }

  /**
   * 安装插件（校验清单与权限，不启用），返回插件 id；已安装同一 id 时直接返回该 id。
   */
  install(plugin: LazyPlugin | PluginInput): string {
    if (this.#closed) {
      throw new Error('Plugin manager has been disposed')
    }
    const manifest = this.manifestOf(plugin)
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

  /** 已安装插件的 id 列表。 */
  list(): string[] {
    return [...this.#installed.keys()]
  }

  /** 安装并启用懒加载插件。 */
  async load(plugin: LazyPlugin): Promise<void> {
    const id = this.install(plugin)
    await this.enable(id)
  }

  /** 查询插件状态；未安装返回 `'missing'`。 */
  status(id: string): 'missing' | PluginStatus {
    return this.#installed.get(id)?.status ?? 'missing'
  }

  /** 仅宿主装配层使用；不暴露给 Plugin Context。 */
  trustHostPlugin(plugin: DesignerPlugin): void {
    this.#hostPlugins.add(plugin)
  }

  /** 卸载插件，与 {@link PluginManager.dispose} 等价。 */
  uninstall(id: string): boolean {
    return this.dispose(id)
  }

  /**
   * 安装并启用插件；已安装时重新启用。启用失败时移除本次安装。
   *
   * @returns 异步定义或异步 `setup` 期间返回进行中的 Promise。
   */
  /** 安装并启用内置插件（须先经 `trustHostPlugin` 登记）。 */
  use(plugin: DesignerPlugin): void
  /** 安装并启用业务插件定义。 */
  use(plugin: PluginDefinition): Promise<void> | void
  /** 安装并启用任意形态的插件输入。 */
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
    const id = this.manifestOf(plugin).id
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

  /**
   * 安装并启用插件，返回对应的卸载函数；插件已安装时返回空操作。
   *
   * @param plugin - 插件输入。
   * @param onRegister - 卸载函数就绪后的回调（同步场景先于返回触发）。
   * @returns 卸载函数；异步启用时经 Promise 返回。
   */
  useScoped(plugin: DesignerPlugin): PluginDisposer
  useScoped(
    plugin: PluginInput,
    onRegister?: (release: PluginDisposer) => void,
  ): PluginDisposer | Promise<PluginDisposer>
  useScoped(
    plugin: PluginInput,
    onRegister?: (release: PluginDisposer) => void,
  ): PluginDisposer | Promise<PluginDisposer> {
    const id = this.manifestOf(plugin).id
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
    onRegister?.(release)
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
        result = definition.setup(this.createHostContext(scope))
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

  private createHostContext(scope: PluginScope): EditorContext {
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

  private manifestOf(plugin: LazyPlugin | PluginInput): PluginManifest {
    if ('manifest' in plugin) {
      if (!plugin.manifest) {
        throw new Error('Plugins require a manifest')
      }
      return plugin.manifest
    }
    if (!this.#hostPlugins.has(plugin)) {
      throw new Error('Plugins require a manifest')
    }
    return {
      apiVersion: '1.0',
      id: plugin.name,
      permissions: [],
      version: '1.0.0',
    }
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

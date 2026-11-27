/** 装配和关闭主进程服务；释放服务前可先断开外部请求入口。 */
export function createServiceContainer<Services extends object>(
  beforeRelease?: () => Promise<void> | void,
) {
  const registrations: {
    activate(): Promise<void>
    name: keyof Services
  }[] = []
  const instances = new Map<keyof Services, unknown>()
  const registered = new Set<keyof Services>()
  const disposals: {
    dispose(): Promise<void>
    name: keyof Services
  }[] = []
  let state: 'created' | 'started' | 'starting' | 'stopped' | 'stopping' =
    'created'
  let stopRequested = false
  let startup: Promise<void> | undefined
  let shutdown: Promise<void> | undefined

  /** 读取已经完成启动且尚未释放的服务。 */
  function get<Name extends keyof Services>(name: Name): Services[Name] {
    if (!instances.has(name)) {
      throw new Error(`Service is unavailable: ${String(name)}`)
    }
    return instances.get(name) as Services[Name]
  }

  /** 注册服务及其直接依赖，依赖必须先于使用方注册。 */
  function register<
    Name extends keyof Services,
    Dependency extends keyof Services,
  >(
    name: Name,
    dependencies: readonly Dependency[],
    factory: (
      services: Pick<Services, Dependency>,
    ) => Promise<Services[Name]> | Services[Name],
    dispose?: (service: Services[Name]) => Promise<void> | void,
  ): void {
    if (state !== 'created') {
      throw new Error('Cannot register services after startup begins')
    }
    if (registered.has(name)) {
      throw new Error(`Service is already registered: ${String(name)}`)
    }
    for (const dependency of dependencies) {
      if (!registered.has(dependency)) {
        throw new Error(
          `Service ${String(name)} requires an earlier registration: ${String(dependency)}`,
        )
      }
    }
    registered.add(name)
    registrations.push({
      async activate() {
        const inputs = Object.fromEntries(
          dependencies.map((dependency) => [dependency, get(dependency)]),
        ) as Pick<Services, Dependency>
        const service = await factory(inputs)
        instances.set(name, service)
        disposals.push({
          async dispose() {
            await dispose?.(service)
          },
          name,
        })
      },
      name,
    })
  }

  /** 逆序释放已创建的服务，并汇总全部释放错误。 */
  async function release(): Promise<void> {
    const errors: unknown[] = []
    try {
      await beforeRelease?.()
    } catch (error) {
      errors.push(error)
    }
    for (const entry of disposals.splice(0).reverse()) {
      try {
        await entry.dispose()
      } catch (error) {
        errors.push(error)
      } finally {
        instances.delete(entry.name)
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, 'Failed to release services')
    }
  }

  /** 依次启动服务；失败时回滚已经创建的实例。 */
  async function startServices(): Promise<void> {
    try {
      for (const registration of registrations) {
        if (stopRequested) {
          throw new ServiceStartCanceled()
        }
        await registration.activate()
      }
      if (stopRequested) {
        throw new ServiceStartCanceled()
      }
      state = 'started'
    } catch (error) {
      try {
        await release()
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Failed to start services and release initialized services',
          { cause: cleanupError },
        )
      } finally {
        state = 'stopped'
      }
      throw error
    }
  }

  /** 启动所有已注册服务；并发调用共享同一次启动。 */
  function start(): Promise<void> {
    if (startup && (state === 'starting' || state === 'started')) {
      return startup
    }
    if (state !== 'created') {
      return Promise.reject(new Error('Service container has been stopped'))
    }
    state = 'starting'
    startup = Promise.resolve().then(startServices)
    return startup
  }

  /** 等待启动结束并逆序释放服务；重复调用共享同一次关闭。 */
  function close(): Promise<void> {
    if (shutdown) {
      return shutdown
    }
    stopRequested = true
    state = 'stopping'
    shutdown = Promise.resolve().then(async () => {
      try {
        if (startup) {
          try {
            await startup
          } catch (error) {
            if (error instanceof ServiceStartCanceled) {
              return
            }
            throw error
          }
        }
        await release()
      } finally {
        state = 'stopped'
      }
    })
    return shutdown
  }

  return { close, get, register, start }
}

/** 标识关闭请求中断了尚未完成的启动。 */
class ServiceStartCanceled extends Error {
  constructor() {
    super('Service startup was canceled')
  }
}

/** Runtime 装配模块共享的容器类型。 */
export type ServiceContainer<Services extends object> = ReturnType<
  typeof createServiceContainer<Services>
>

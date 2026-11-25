/** 按服务名称读取已经启动的实例。 */
export interface ServiceResolver<Services extends object> {
  get<Name extends keyof Services>(name: Name): Services[Name]
}

/** 装配和关闭有明确启动顺序的主进程服务。 */
export function createServiceContainer<Services extends object>() {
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

  const resolver: ServiceResolver<Services> = { get }

  /** 注册按声明顺序创建的服务及其释放函数。 */
  function register<Name extends keyof Services>(
    name: Name,
    factory: (
      services: ServiceResolver<Services>,
    ) => Promise<Services[Name]> | Services[Name],
    dispose?: (service: Services[Name]) => Promise<void> | void,
  ): void {
    if (state !== 'created') {
      throw new Error('Cannot register services after startup begins')
    }
    if (registered.has(name)) {
      throw new Error(`Service is already registered: ${String(name)}`)
    }
    registered.add(name)
    registrations.push({
      async activate() {
        const service = await factory(resolver)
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
      try {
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

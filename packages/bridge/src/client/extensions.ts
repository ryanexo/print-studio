import type { PrintClientEvents, PrintClientMiddlewareStages } from './types'

function createRegistry<Contexts, Result>() {
  type Handlers = {
    [K in keyof Contexts]?: Set<(context: Contexts[K]) => Result>
  }
  let entries: Handlers = Object.create(null)

  return {
    add<K extends keyof Contexts>(
      name: K,
      handler: (context: Contexts[K]) => Result,
    ) {
      const handlers = (entries[name] ??= new Set())
      const registration = (context: Contexts[K]) => handler(context)
      handlers.add(registration)
      return () => {
        handlers.delete(registration)
      }
    },
    clear() {
      entries = Object.create(null)
    },
    get<K extends keyof Contexts>(name: K) {
      return entries[name]
    },
  }
}

/** 管理本地事件和可等待的中间件，两种注册互不影响。 */
export function createClientExtensions() {
  const events = createRegistry<PrintClientEvents, void>()
  const middleware = createRegistry<
    PrintClientMiddlewareStages,
    Promise<void> | void
  >()

  return {
    clear() {
      events.clear()
      middleware.clear()
    },
    emit<K extends keyof PrintClientEvents>(
      event: K,
      payload: PrintClientEvents[K],
      isCurrent?: () => boolean,
    ) {
      const handlers = events.get(event)
      if (!handlers) {
        return
      }
      for (const handler of Array.from(handlers)) {
        if (isCurrent && !isCurrent()) {
          break
        }
        if (!handlers.has(handler)) {
          continue
        }
        try {
          void Promise.resolve(handler(payload)).catch((error: unknown) =>
            console.error(error),
          )
        } catch (error) {
          console.error(error)
        }
      }
    },
    on: events.add,
    run<K extends keyof PrintClientMiddlewareStages>(
      stage: K,
      context: PrintClientMiddlewareStages[K],
      signal: AbortSignal,
    ): Promise<void> | undefined {
      const handlers = Array.from(middleware.get(stage) ?? [])
      if (!handlers.length) {
        return
      }
      return (async () => {
        for (const handler of handlers) {
          signal.throwIfAborted()
          await handler(context)
        }
      })()
    },
    use: middleware.add,
  }
}

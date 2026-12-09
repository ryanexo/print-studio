import type { PrintClientEvents } from './types'

type Listeners = {
  [K in keyof PrintClientEvents]?: Set<(payload: PrintClientEvents[K]) => void>
}

/** 管理本地状态事件；监听器不会阻塞会话。 */
export function createClientEvents() {
  let entries: Listeners = Object.create(null)

  return {
    clear() {
      entries = Object.create(null)
    },
    emit<K extends keyof PrintClientEvents>(
      event: K,
      payload: PrintClientEvents[K],
      isCurrent?: () => boolean,
    ) {
      const handlers = entries[event]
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
    on<K extends keyof PrintClientEvents>(
      event: K,
      listener: (payload: PrintClientEvents[K]) => void,
    ): () => void {
      const handlers = (entries[event] ??= new Set())
      const registration = (payload: PrintClientEvents[K]) => listener(payload)
      handlers.add(registration)
      return () => {
        handlers.delete(registration)
      }
    },
  }
}

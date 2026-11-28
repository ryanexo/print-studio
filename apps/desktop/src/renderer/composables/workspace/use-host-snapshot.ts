import { onBeforeUnmount, shallowRef } from 'vue'

/** 订阅宿主快照；推送事件优先于初始查询，并随组件卸载取消订阅。 */
export function useHostSnapshot<T>(options: {
  initial: T
  read: () => Promise<T>
  reportError: (cause: unknown) => void
  subscribe: (listener: (value: T) => void) => () => void
}) {
  const snapshot = shallowRef(options.initial)
  let received = false
  let disposed = false
  const unsubscribe = options.subscribe((value) => {
    received = true
    snapshot.value = value
  })
  void options.read().then(
    (value) => {
      if (!disposed && !received) {
        snapshot.value = value
      }
    },
    (cause: unknown) => {
      if (!disposed) {
        options.reportError(cause)
      }
    },
  )
  onBeforeUnmount(() => {
    disposed = true
    unsubscribe()
  })
  return snapshot
}

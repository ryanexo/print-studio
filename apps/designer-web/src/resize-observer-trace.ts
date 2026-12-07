const MAX_DELIVERIES = 40

/** 记录最近的尺寸通知及观察器创建位置，排查浏览器未投递通知的诊断。 */
export function installResizeObserverTrace(): () => void {
  const nativeObserver = window.ResizeObserver
  const deliveries: {
    atMs: number
    observer: number
    stack: string | undefined
    targets: {
      className: null | string
      component: null | string
      height: number
      tag: string
      width: number
    }[]
  }[] = []
  let nextObserver = 0
  let active = true

  class TracedResizeObserver extends nativeObserver {
    constructor(callback: ResizeObserverCallback) {
      const id = ++nextObserver
      const stack = new Error('观察器创建位置').stack
      super(function (entries, observer) {
        if (active) {
          deliveries.push({
            atMs: performance.now(),
            observer: id,
            stack,
            targets: entries.map(({ contentRect, target }) => {
              const part = target.closest('[data-test-part], [data-component]')
              return {
                className: target.getAttribute('class'),
                component:
                  part?.getAttribute('data-test-part') ??
                  part?.getAttribute('data-component') ??
                  null,
                height: contentRect.height,
                tag: target.localName,
                width: contentRect.width,
              }
            }),
          })
          if (deliveries.length > MAX_DELIVERIES) {
            deliveries.shift()
          }
        }
        callback.call(observer, entries, observer)
      })
    }
  }

  function report(event: ErrorEvent): void {
    if (event.message?.startsWith('ResizeObserver loop')) {
      console.warn('[ResizeObserver trace]', {
        atMs: performance.now(),
        deliveries: deliveries.slice(),
        message: event.message,
      })
    }
  }

  window.ResizeObserver = TracedResizeObserver
  window.addEventListener('error', report, true)
  return () => {
    active = false
    deliveries.length = 0
    window.removeEventListener('error', report, true)
    if (window.ResizeObserver === TracedResizeObserver) {
      window.ResizeObserver = nativeObserver
    }
  }
}

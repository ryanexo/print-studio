const occupied = new WeakSet<HTMLElement>()
const failedShells = new WeakMap<HTMLElement, () => void>()

/** 移除容器中上一次启动留下的失败页。 */
export function dismissFailedStartup(container: HTMLElement): void {
  const dismiss = failedShells.get(container)
  failedShells.delete(container)
  dismiss?.()
}

/** 记录失败页，返回只解除当前记录的函数。 */
export function retainFailedStartup(
  container: HTMLElement,
  dismiss: () => void,
): () => void {
  dismissFailedStartup(container)
  failedShells.set(container, dismiss)
  return () => {
    if (failedShells.get(container) === dismiss) {
      failedShells.delete(container)
    }
  }
}

/** 检查容器是否可用于启动或挂载设计器。 */
function assertDesignerContainerAvailable(container: HTMLElement): void {
  if (occupied.has(container)) {
    throw new Error(
      'A designer is already mounted or starting in this container',
    )
  }
}

/** 占用容器直到调用返回的释放函数。 */
export function reserveDesignerContainer(container: HTMLElement): () => void {
  if (
    typeof HTMLElement === 'undefined' ||
    !(container instanceof HTMLElement)
  ) {
    throw new Error('A designer requires an HTML container in a browser')
  }
  assertDesignerContainerAvailable(container)
  dismissFailedStartup(container)
  occupied.add(container)
  let released = false
  return () => {
    if (!released) {
      released = true
      occupied.delete(container)
    }
  }
}

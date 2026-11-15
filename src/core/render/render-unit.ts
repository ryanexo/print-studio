/** 隔离一次渲染操作；元素可在自己的最小渲染单元上复用。恢复只执行一次。 */
export function renderUnit<T>(
  render: () => T,
  onFailure: (error: unknown) => void,
  recover: (error: unknown) => T,
): T {
  try {
    return render()
  } catch (error) {
    onFailure(error)
    return recover(error)
  }
}

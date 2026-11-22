/**
 * 隔离执行一次渲染操作：失败时上报错误并返回恢复函数的降级结果，
 * 使局部失败不影响整体渲染。
 */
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

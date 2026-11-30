/**
 * 在途请求注册表：连接内的 `id` → 未决条目，带数量上限检查。
 */
export class InFlightRegistry<T> {
  /**
   * 当前在途数量。
   */
  get size(): number {
    return this.entries.size
  }

  private readonly entries = new Map<string, T>()

  /**
   * 创建注册表。
   *
   * @param max - 同时在途的条目上限；必须为正整数。
   */
  constructor(readonly max: number) {
    if (!Number.isSafeInteger(max) || max < 1)
      throw new RangeError('Invalid in-flight capacity')
  }

  /**
   * 注册在途条目。
   *
   * @param id - 请求关联 ID。
   * @param entry - 条目。
   * @returns 注册成功为真；已达上限或 ID 重复为假。
   */
  add(id: string, entry: T): boolean {
    if (this.entries.size >= this.max || this.entries.has(id)) {
      return false
    }
    this.entries.set(id, entry)
    return true
  }

  /**
   * 清空注册表并对每个条目执行清理回调。
   *
   * @param cleanup - 清理回调；在遍历后统一执行，回调内不得再修改注册表。
   */
  clear(cleanup?: (id: string, entry: T) => void): void {
    const drained = [...this.entries.entries()]
    this.entries.clear()
    if (cleanup) {
      for (const [id, entry] of drained) {
        cleanup(id, entry)
      }
    }
  }

  /**
   * 查询在途条目。
   *
   * @param id - 请求关联 ID。
   * @returns 对应条目；不存在时返回 `undefined`。
   */
  get(id: string): T | undefined {
    return this.entries.get(id)
  }

  /**
   * 移除在途条目。
   *
   * @param id - 请求关联 ID。
   * @returns 被移除的条目；不存在时返回 `undefined`。
   */
  remove(id: string): T | undefined {
    const entry = this.entries.get(id)
    this.entries.delete(id)
    return entry
  }
}

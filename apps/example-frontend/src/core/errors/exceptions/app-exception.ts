/**
 * 应用异常基类：携带上下文与原始错误，支持链式附加上下文。
 */
export class AppException<T> extends Error {
  protected context: T | undefined
  protected prev: Error | undefined

  constructor(message: string, prev?: Error) {
    super(message)
    this.prev = prev
  }

  public getContext(): T | undefined {
    return this.context
  }

  public unwrap(): Error | undefined {
    return this.prev
  }

  public withContext(context: T): this {
    this.context = context
    return this
  }
}

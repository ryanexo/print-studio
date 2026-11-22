const silentExceptionBrand = Symbol.for(
  'portable-error-handling.SilentException',
)

/**
 * 静默异常：表示预期内、不向使用者提示的错误（如取消），
 * 由内置静默规则识别为已处理并跳过上报。
 */
export class SilentException extends Error {
  /** 跨实例识别用的品牌标记。 */
  readonly [silentExceptionBrand] = true

  constructor(message?: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'SilentException'
  }
}

/** 判断错误是否为 {@link SilentException}，含带品牌标记的实例。 */
export function isSilentException(error: unknown): error is SilentException {
  if (error instanceof SilentException) {
    return true
  }

  if (typeof error !== 'object' || error === null) {
    return false
  }

  try {
    return Reflect.get(error, silentExceptionBrand) === true
  } catch {
    return false
  }
}

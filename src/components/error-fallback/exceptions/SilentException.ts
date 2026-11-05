const silentExceptionBrand = Symbol.for(
  'portable-error-handling.SilentException',
)

export class SilentException extends Error {
  readonly [silentExceptionBrand] = true

  constructor(message?: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'SilentException'
  }
}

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

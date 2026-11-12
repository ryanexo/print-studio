import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

export class SaasHttpError extends DesignerException {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(trans('app.saas.requestFailed'), {
      code: 'saas.http-failed',
      detail: message,
    })
    this.name = 'SaasHttpError'
  }
}

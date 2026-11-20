import { DesignerException } from '@printstack/print-studio/core'

import { transSaas } from './locale'

export class SaasHttpError extends DesignerException {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(transSaas('requestFailed'), {
      code: 'saas.http-failed',
      detail: message,
    })
    this.name = 'SaasHttpError'
  }
}

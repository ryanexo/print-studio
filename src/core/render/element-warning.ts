import { trans } from '@/locales/runtime'

import type { ElementNode } from '../types'

import { describeError } from '../errors'

export function elementFailureWarning(
  node: ElementNode,
  error: unknown,
): string {
  return trans('core.pageExtensions.elementFailed', {
    elementName: node.name || node.id,
    message:
      error instanceof Error && error.cause
        ? describeError(error) + ' · ' + describeError(error.cause)
        : describeError(error),
  })
}

export function reportElementFailure(
  node: ElementNode,
  error: unknown,
  onWarning?: (message: string) => void,
): void {
  const message = elementFailureWarning(node, error)
  if (onWarning) {
    onWarning(message)
  } else {
    console.warn(message)
  }
}

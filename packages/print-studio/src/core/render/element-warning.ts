import type { ElementNode } from '../types'

import { trans } from '../../locales/runtime'
import { describeError } from '../errors'

/** 生成元素渲染失败的告警文案：包含元素名称与错误描述。 */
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

/** 上报元素渲染失败：提供 `onWarning` 时回调，否则输出 `console.warn`。 */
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

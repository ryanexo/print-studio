import QRCode from 'qrcode'

import type { ElementNode } from '../../core/types'

import { containsExpression } from '../../core/data-context'
import { trans } from '../../locales/runtime'

/**
 * 写入二维码内容或纠错级别：手动版本（version）小于当前内容所需的
 * 最小版本时，自动抬升到最小可用版本。属性面板 value / level 字段的写入器。
 */
export function setQrCodeContent(
  node: ElementNode,
  key: 'level' | 'value',
  value: unknown,
): Partial<ElementNode> {
  const props = { ...node.props, [key]: value }
  const version = Number(props.version ?? 0)
  const minimumVersion = getMinimumVersion(props)
  if (
    Number.isInteger(version) &&
    version > 0 &&
    version <= 40 &&
    minimumVersion !== undefined &&
    version < minimumVersion
  ) {
    props.version = minimumVersion
  }
  return { props }
}

/** 当前内容在指定纠错级别下所需的最小版本号；内容为空、含表达式或无法编码时返回 undefined。 */
function getMinimumVersion(props: Record<string, unknown>): number | undefined {
  const value = String(props.value ?? '')
  if (!value || containsExpression(value)) {
    return undefined
  }
  try {
    return QRCode.create(value, {
      errorCorrectionLevel: (props.level ?? 'M') as 'H' | 'L' | 'M' | 'Q',
    }).version
  } catch {
    return undefined
  }
}

/**
 * 计算二维码的属性面板校验反馈：版本越界、内容为空或超出容量时返回 error；
 * 内容含绑定表达式时提示容量随数据变化；版本低于内容所需最小版本时
 * 返回 error 与最小版本说明。属性面板 value / version 字段的 feedback 回调。
 *
 * @param previousNode - 修改前的节点；版本被自动抬升时据此生成 info 提示。
 */
export function getQrCodeFeedback(
  node: ElementNode,
  previousNode?: ElementNode,
): {
  error?: string
  help: string
  info?: string
} {
  const value = String(node.props.value ?? '')
  const level = (node.props.level ?? 'M') as 'H' | 'L' | 'M' | 'Q'
  const version = Number(node.props.version ?? 0)
  const help = trans('elements.qrcodeElement.capacityHelp')

  if (!Number.isInteger(version) || version < 0 || version > 40) {
    return { error: trans('elements.qrcodeElement.invalidVersion'), help }
  }
  if (containsExpression(value)) {
    return { help: trans('elements.qrcodeElement.boundCapacityHelp') }
  }
  if (!value) {
    return { error: trans('elements.qrcodeElement.emptyContent'), help }
  }

  const minimumVersion = getMinimumVersion(node.props)
  if (minimumVersion === undefined) {
    return { error: trans('elements.qrcodeElement.capacityExceeded'), help }
  }

  const contentHelp = trans('elements.qrcodeElement.minimumVersionHelp', {
    level,
    version: minimumVersion,
  })
  if (version > 0 && version < minimumVersion) {
    return {
      error: trans('elements.qrcodeElement.versionTooSmall', {
        version: minimumVersion,
      }),
      help: contentHelp,
    }
  }

  const previousVersion = Number(previousNode?.props.version ?? 0)
  if (
    previousNode &&
    (previousNode.props.value !== node.props.value ||
      previousNode.props.level !== node.props.level) &&
    previousVersion > 0 &&
    previousVersion < minimumVersion &&
    version === minimumVersion
  ) {
    return {
      help: contentHelp,
      info: trans('elements.qrcodeElement.versionAdjusted', {
        previousVersion,
        version,
      }),
    }
  }

  return { help: contentHelp }
}

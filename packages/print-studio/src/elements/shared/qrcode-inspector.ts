import QRCode from 'qrcode'

import type { ElementNode } from '@/core/types'

import { containsExpression } from '@/core/data-context'
import { trans } from '@/locales/runtime'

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

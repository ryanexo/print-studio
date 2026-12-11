import type { InspectorField } from '../../core/types'

import { resolveTextWrapMode } from '../../core/render/text-wrap'
import { trans } from '../../locales/runtime'

/** 文本排版共享的换行规则设置。 */
export const textWrapField: InspectorField = {
  advanced: true,
  batchEditable: true,
  key: 'wrapMode',
  get label() {
    return trans('elements.textWrap.wrapModeLabel')
  },
  options: [
    {
      get label() {
        return trans('elements.textWrap.overflowOption')
      },
      value: 'overflow',
    },
    {
      get label() {
        return trans('elements.textWrap.normalOption')
      },
      value: 'normal',
    },
    {
      get label() {
        return trans('elements.textWrap.characterOption')
      },
      value: 'character',
    },
  ],
  type: 'select',
  value: {
    get(node) {
      return resolveTextWrapMode(node.props.wrapMode)
    },
    set(node, value) {
      return { props: { ...node.props, wrapMode: resolveTextWrapMode(value) } }
    },
  },
}

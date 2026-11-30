import type { PropType } from 'vue'

import { ChevronDownIcon } from 'tdesign-icons-vue-next'
import { Button as TButton } from 'tdesign-vue-next'
import { defineComponent } from 'vue'

import { trans } from '../../../locales/runtime'

/**
 * 内置布局共用的「展开/收起」切换按钮
 */
export default defineComponent({
  emits: ['toggle'],
  name: 'SFormCollapseToggle',
  props: {
    collapsed: { required: true, type: Boolean },
    text: {
      default: undefined,
      type: Array as unknown as PropType<[string, string] | undefined>,
    },
  },
  setup(props, { emit }) {
    return () => (
      <TButton
        onClick={() => emit('toggle')}
        size="small"
        theme="primary"
        variant="text"
      >
        {{
          default: () => [
            props.collapsed
              ? (props.text?.[0] ??
                trans('components.collapseToggle.expandButton'))
              : (props.text?.[1] ??
                trans('components.collapseToggle.collapseButton')),
            <ChevronDownIcon
              style={{
                marginLeft: '4px',
                transform: props.collapsed ? undefined : 'rotate(180deg)',
                transition: 'transform 0.2s',
              }}
            />,
          ],
        }}
      </TButton>
    )
  },
})

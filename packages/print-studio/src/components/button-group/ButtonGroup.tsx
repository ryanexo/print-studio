import type { DropdownProps } from 'tdesign-vue-next'
import type { PropType } from 'vue'

import { omit } from 'es-toolkit'
import { Button, Dropdown } from 'tdesign-vue-next'
import { defineComponent } from 'vue'

import { withPopupLayer } from '@/components/popup-layer/with-popup-layer'
import { useClassPrefix } from '@/composables/use-class-prefix'

import type {
  ActionProps,
  ButtonGroupActionClickContext,
  ButtonGroupClickContext,
  ButtonGroupProps,
} from './types/button-group'

/**
 * gap 单位的换算系数：1 单位 = 0.25rem（TDesign 4px 栅格）
 */
const REM_PER_GAP_UNIT = 0.25
const ManagedDropdown = withPopupLayer(Dropdown)

/**
 * 从点击上下文构造组级 click 事件载荷；
 * 仅 dropdown 菜单项点击时携带 value
 */
function buildClickContext(
  payload: ButtonGroupActionClickContext,
  id: number | string,
): ButtonGroupClickContext {
  const clickContext: ButtonGroupClickContext = { e: payload.e, id }

  if (payload.value !== undefined) {
    clickContext.value = payload.value
  }

  return clickContext
}

const Action = defineComponent({
  emits: {
    click: (_: ButtonGroupActionClickContext) => true,
  },
  name: 'ButtonGroupAction',
  props: {
    action: {
      required: true,
      type: Object as PropType<ActionProps>,
    },
    groupDisabled: {
      default: undefined,
      type: Boolean as PropType<ButtonGroupProps['disabled']>,
    },
    groupLoading: {
      default: undefined,
      type: Boolean as PropType<ButtonGroupProps['loading']>,
    },
    groupSize: {
      default: undefined,
      type: String as PropType<ButtonGroupProps['size']>,
    },
  },
  setup(props, { emit }) {
    function buildDropdownProps(
      dropdown: NonNullable<ActionProps['dropdown']>,
    ): DropdownProps {
      const baseProps: DropdownProps = Array.isArray(dropdown)
        ? { options: dropdown, trigger: 'click' }
        : { trigger: 'click', ...dropdown }

      return {
        ...baseProps,

        // 菜单项（含子菜单）点击统一冒泡为组级 click；
        // 对象形式传入的原始 onClick 仍需优先执行
        async onClick(dropdownItem, context) {
          await baseProps.onClick?.(dropdownItem, context)

          emit('click', { e: context.e, value: dropdownItem.value })
        },
      }
    }

    async function handleClick(event: MouseEvent) {
      await props.action.onClick?.(event)

      emit('click', { e: event })
    }

    return () => {
      const { dropdown, slots, text } = props.action

      const buttonProps: {
        // TDesign Button 的 props 类型未声明 id；运行时经 attrs 透传到根 button 元素
        id: string
        size?: ButtonGroupProps['size']
      } & Omit<
        ActionProps,
        'dropdown' | 'id' | 'onClick' | 'slots' | 'text' | 'visible'
      > = {
        ...omit(props.action, [
          'dropdown',
          'id',
          'onClick',
          'slots',
          'text',
          'visible',
        ]),
        id: String(props.action.id),
      }

      const groupSlots = text ? { ...slots, default: () => text } : slots

      // 组级状态只允许"收紧"：强制置灰 / 强制 loading；
      // 组级显式传 false 或未传时，保留按钮级自身的状态
      if (props.groupDisabled === true) {
        buttonProps.disabled = true
      }
      if (props.groupLoading === true) {
        buttonProps.loading = true
      }
      if (props.groupSize !== undefined) {
        buttonProps.size = props.groupSize
      }

      const button = (
        <Button {...buttonProps} onClick={handleClick}>
          {groupSlots}
        </Button>
      )

      if (!dropdown) {
        return button
      }

      return (
        <ManagedDropdown {...buildDropdownProps(dropdown)}>
          {button}
        </ManagedDropdown>
      )
    }
  },
})

const ButtonGroup = defineComponent({
  emits: {
    click: (_: ButtonGroupClickContext) => true,
  },
  name: 'ButtonGroup',
  props: {
    actions: {
      required: true,
      type: Array as PropType<ButtonGroupProps['actions']>,
    },
    disabled: {
      default: undefined,
      type: Boolean as PropType<ButtonGroupProps['disabled']>,
    },
    gap: {
      // 默认 2 单位（0.5rem = 8px），单位语义见 ButtonGroupProps.gap
      default: 2,
      type: Number as PropType<ButtonGroupProps['gap']>,
    },
    loading: {
      default: undefined,
      type: Boolean as PropType<ButtonGroupProps['loading']>,
    },
    size: {
      default: undefined,
      type: String as PropType<ButtonGroupProps['size']>,
    },
    wrap: {
      // 默认允许换行（弹窗页脚等窄容器）；工具条单行场景传 false
      default: true,
      type: Boolean as PropType<ButtonGroupProps['wrap']>,
    },
  },
  setup(props, { emit }) {
    const bem = useClassPrefix()
    function createActionClickHandler(action: ActionProps) {
      return (payload: ButtonGroupActionClickContext) => {
        emit('click', buildClickContext(payload, action.id))
      }
    }

    return () => {
      const gapStyle = props.gap * REM_PER_GAP_UNIT + 'rem'

      return (
        <div
          class={[
            bem('button-group'),
            'flex',
            props.wrap ? 'flex-wrap' : 'flex-nowrap',
          ]}
          role="group"
          style={{ columnGap: gapStyle, rowGap: gapStyle }}
        >
          {props.actions
            .filter((action) => action.visible !== false)
            .map((action) => (
              <Action
                action={action}
                groupDisabled={props.disabled}
                groupLoading={props.loading}
                groupSize={props.size}
                key={action.id}
                onClick={createActionClickHandler(action)}
              />
            ))}
        </div>
      )
    }
  },
})

export { ButtonGroup as default }

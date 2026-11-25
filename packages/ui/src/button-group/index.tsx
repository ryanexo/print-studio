import type { DropdownProps } from 'tdesign-vue-next'
import type { Component, PropType } from 'vue'

import { omit } from 'es-toolkit'
import { Button, Dropdown } from 'tdesign-vue-next'
import { defineComponent, h } from 'vue'

import type {
  ActionProps,
  ButtonGroupActionClickContext,
  ButtonGroupClickContext,
  ButtonGroupProps,
} from './types'

export type {
  ActionProps,
  ButtonGroupActionClickContext,
  ButtonGroupClickContext,
  ButtonGroupEvents,
  ButtonGroupProps,
} from './types'

/** 按钮组使用的宿主类名与弹层能力。 */
export interface ButtonGroupDependencies {
  useClassPrefix(): (name: string) => string
  withPopupLayer(component: Component): Component
}

/** 创建使用指定弹层和类名前缀能力的按钮组组件。 */
export function createButtonGroup(dependencies: ButtonGroupDependencies) {
  const ManagedDropdown = dependencies.withPopupLayer(Dropdown)

  const ButtonGroupAction = defineComponent({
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
          async onClick(dropdownItem, context) {
            await baseProps.onClick?.(dropdownItem, context)
            emit('click', { e: context.e, value: dropdownItem.value })
          },
        }
      }

      async function handleClick(event: MouseEvent): Promise<void> {
        await props.action.onClick?.(event)
        emit('click', { e: event })
      }

      return () => {
        const { dropdown, slots, text } = props.action
        const buttonProps: Omit<
          ActionProps,
          'dropdown' | 'id' | 'onClick' | 'slots' | 'text' | 'visible'
        > & {
          id: string
          size?: ButtonGroupProps['size']
        } = {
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

        return h(ManagedDropdown, buildDropdownProps(dropdown), {
          default: () => button,
        })
      }
    },
  })

  return defineComponent({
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
        default: true,
        type: Boolean as PropType<ButtonGroupProps['wrap']>,
      },
    },
    setup(props, { emit }) {
      const bem = dependencies.useClassPrefix()

      function createActionClickHandler(action: ActionProps) {
        return (payload: ButtonGroupActionClickContext) => {
          const context: ButtonGroupClickContext = {
            e: payload.e,
            id: action.id,
          }
          if (payload.value !== undefined) {
            context.value = payload.value
          }
          emit('click', context)
        }
      }

      return () => {
        const gapStyle = props.gap * 0.25 + 'rem'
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
                <ButtonGroupAction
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
}

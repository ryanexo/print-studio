import type { PopupProps, PopupVisibleChangeContext } from 'tdesign-vue-next'
import type { Component, PropType } from 'vue'

import { defineComponent, getCurrentInstance, h } from 'vue'

import { usePopupLayer } from './use-popup-layer'

export function withPopupLayer(
  component: Component,
  visibilityEvent: 'popup' | 'popupProps' = 'popupProps',
) {
  return defineComponent({
    emits: ['update:modelValue'],
    inheritAttrs: false,
    name: 'PopupLayer',
    props: {
      modelValue: { default: undefined, type: null },
      popupProps: { default: undefined, type: Object as PropType<PopupProps> },
      popupVisible: { default: undefined, type: Boolean },
    },
    setup(props, { attrs, emit, slots }) {
      const instance = getCurrentInstance()
      const layer = usePopupLayer(
        () => {
          return {
            ...props.popupProps,
            defaultVisible: Boolean(
              attrs.defaultPopupVisible ?? props.popupProps?.defaultVisible,
            ),
            onVisibleChange,
          }
        },
        visibilityEvent,
        () => {
          return props.popupVisible
        },
      )

      function onVisibleChange(
        value: boolean,
        context: PopupVisibleChangeContext,
      ): void {
        if (visibilityEvent === 'popup') {
          const handler = attrs.onPopupVisibleChange
          if (typeof handler === 'function') {
            handler(value, context)
          }
        } else {
          props.popupProps?.onVisibleChange?.(value, context)
        }
      }

      return () => {
        const bindings = instance?.vnode.props ?? {}
        const componentProps = {
          ...attrs,
          ...(Object.hasOwn(bindings, 'modelValue') ||
          Object.hasOwn(bindings, 'model-value')
            ? { modelValue: props.modelValue }
            : {}),
          'onUpdate:modelValue': (value: unknown) => {
            emit('update:modelValue', value)
          },
          popupProps: layer.popupProps.value,
        }
        // 仅在父组件真正绑定时透传 popupVisible：始终携带该 key（即使值为
        // undefined）会让 TDesign 的 useDefaultValue 判定为受控模式，组件不再
        // 维护内部开关状态，Select 选中选项后便不会收起。
        if (props.popupVisible !== undefined) {
          Object.assign(componentProps, {
            popupVisible: props.popupVisible,
          })
        }

        if (visibilityEvent === 'popup') {
          Object.assign(componentProps, {
            onPopupVisibleChange: layer.onVisibleChange,
          })
        }

        return h(component, componentProps, slots)
      }
    },
  })
}

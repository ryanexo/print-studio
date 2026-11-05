import type { PopupProps, PopupVisibleChangeContext } from 'tdesign-vue-next'
import type { Component, PropType } from 'vue'

import { defineComponent, h, inject, ref } from 'vue'

import { useZIndex, ZIndexKey } from '@/composables/use-z-index'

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
      const manager = inject(ZIndexKey, null)
      const visible = ref(
        Boolean(attrs.defaultPopupVisible ?? props.popupProps?.defaultVisible),
      )
      const overlay = manager
        ? useZIndex(
            () => {
              return (
                props.popupVisible ??
                props.popupProps?.visible ??
                props.popupProps?.modelValue ??
                visible.value
              )
            },
            () => {
              return { zIndex: props.popupProps?.zIndex }
            },
            manager,
          )
        : undefined

      function onVisibleChange(
        value: boolean,
        context: PopupVisibleChangeContext,
      ): void {
        visible.value = value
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
        const componentProps = {
          ...attrs,
          modelValue: props.modelValue,
          'onUpdate:modelValue': (value: unknown) => {
            emit('update:modelValue', value)
          },
          popupProps: props.popupProps,
          popupVisible: props.popupVisible,
        }

        if (overlay) {
          componentProps.popupProps = {
            ...props.popupProps,
            zIndex: overlay.zIndex.value,
          }

          if (visibilityEvent === 'popup') {
            Object.assign(componentProps, {
              onPopupVisibleChange: onVisibleChange,
            })
          } else {
            componentProps.popupProps.onVisibleChange = onVisibleChange
          }
        }

        return h(component, componentProps, slots)
      }
    },
  })
}

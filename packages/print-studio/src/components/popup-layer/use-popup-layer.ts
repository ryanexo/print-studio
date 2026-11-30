import type { PopupProps, PopupVisibleChangeContext } from 'tdesign-vue-next'
import type { MaybeRefOrGetter } from 'vue'

import { computed, inject, ref, toValue } from 'vue'

import { useZIndex, ZIndexKey } from '../../composables/use-z-index'
import { PopupContainerKey } from './container'

export function usePopupLayer(
  options: MaybeRefOrGetter<PopupProps> = {},
  visibilityEvent: 'popup' | 'popupProps' = 'popupProps',
  controlledVisible?: MaybeRefOrGetter<boolean | undefined>,
) {
  const manager = inject(ZIndexKey, null)
  const container = inject(PopupContainerKey, undefined)
  const visible = ref(Boolean(toValue(options).defaultVisible))
  const popupVisible = computed(() => {
    return (
      toValue(controlledVisible) ??
      toValue(options).visible ??
      toValue(options).modelValue ??
      visible.value
    )
  })
  const overlay = manager
    ? useZIndex(
        popupVisible,
        () => {
          return { zIndex: toValue(options).zIndex }
        },
        manager,
      )
    : undefined
  const popupProps = computed<PopupProps>(() => {
    const result: PopupProps = {
      ...(container ? { attach: () => container() ?? document.body } : {}),
      ...toValue(options),
      ...(overlay ? { zIndex: overlay.zIndex.value } : {}),
    }
    if (visibilityEvent === 'popupProps') {
      result.onVisibleChange = onVisibleChange
    } else {
      delete result.onVisibleChange
    }
    return result
  })

  function onVisibleChange(
    value: boolean,
    context: PopupVisibleChangeContext,
  ): void {
    visible.value = value
    toValue(options).onVisibleChange?.(value, context)
  }

  return { onVisibleChange, popupProps }
}

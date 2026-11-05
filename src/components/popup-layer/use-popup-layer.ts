import type { PopupProps, PopupVisibleChangeContext } from 'tdesign-vue-next'
import type { MaybeRefOrGetter } from 'vue'

import { computed, inject, ref, toValue } from 'vue'

import { useZIndex, ZIndexKey } from '@/composables/use-z-index'

export function usePopupLayer(
  options: MaybeRefOrGetter<PopupProps> = {},
  visibilityEvent: 'popup' | 'popupProps' = 'popupProps',
  controlledVisible?: MaybeRefOrGetter<boolean | undefined>,
) {
  const manager = inject(ZIndexKey, null)
  const visible = ref(Boolean(toValue(options).defaultVisible))
  const popupVisible = computed(function () {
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
        function () {
          return { zIndex: toValue(options).zIndex }
        },
        manager,
      )
    : undefined
  const popupProps = computed<PopupProps>(function () {
    const result: PopupProps = {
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

import type { InjectionKey, MaybeRefOrGetter } from 'vue'

import { computed, inject, onScopeDispose, ref, toValue, watch } from 'vue'

import type { ZIndexOptions, ZIndexService } from '@/core/z-index'

export const ZIndexKey: InjectionKey<ZIndexService> = Symbol('z-index-manager')

export function useZIndex(
  visible: MaybeRefOrGetter<boolean>,
  options: MaybeRefOrGetter<ZIndexOptions> = {},
  injectedService?: ZIndexService,
) {
  const manager = injectedService ?? inject(ZIndexKey)
  if (!manager) {
    throw new Error('ZIndexService must be provided before using useZIndex')
  }

  const service = manager
  const id = ref<number>()
  const lastZIndex = ref<number>()
  const zIndex = computed(() => {
    if (id.value === undefined) {
      return lastZIndex.value
    }

    return service.get(id.value)?.zIndex
  })
  const isTop = computed(() => {
    return id.value !== undefined && service.isTop(id.value)
  })

  function close(): void {
    if (id.value !== undefined) {
      lastZIndex.value = service.get(id.value)?.zIndex
      service.close(id.value)
      id.value = undefined
    }
  }

  function bringToFront(): void {
    if (id.value !== undefined) {
      service.bringToFront(id.value)
    }
  }

  watch(
    [
      () => toValue(visible),
      () => toValue(options).zIndex,
      () => toValue(options).interactive,
    ],
    ([isVisible, explicitZIndex, interactive]) => {
      close()
      if (isVisible) {
        id.value = service.open({ interactive, zIndex: explicitZIndex })
      }
    },
    { flush: 'sync', immediate: true },
  )

  onScopeDispose(close)

  return { bringToFront, close, isTop, zIndex }
}

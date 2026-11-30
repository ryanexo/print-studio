import type { InjectionKey, MaybeRefOrGetter } from 'vue'

import { computed, inject, onScopeDispose, ref, toValue, watch } from 'vue'

import type { ZIndexOptions, ZIndexService } from '../core/z-index'

/** 弹层层级服务的注入键，宿主通过 `provide(ZIndexKey, ...)` 提供 {@link ZIndexService}。 */
export const ZIndexKey: InjectionKey<ZIndexService> = Symbol('z-index-manager')

/**
 * 为弹层（对话框、浮层等）分配和管理 z-index。
 *
 * `visible` 变化时自动登记或注销层级，组件卸载时自动释放；
 * 层级服务通过 `provide(ZIndexKey, ...)` 注入，或经 `injectedService` 显式传入。
 *
 * @param visible - 弹层可见性；可见时登记层级，不可见时注销。
 * @param options - 层级选项，可指定初始层级与是否参与「最上层」判定。
 * @param injectedService - 显式传入的层级服务；缺省从注入获取，缺失时抛出错误。
 * @returns `zIndex` 当前层级、`isTop` 是否为最上层、`close` 手动注销、`bringToFront` 置顶。
 *
 * @example
 * ```ts
 * const { isTop, zIndex } = useZIndex(open)
 * ```
 */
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

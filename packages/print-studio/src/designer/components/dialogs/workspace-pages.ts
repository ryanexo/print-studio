import type { InjectionKey, Ref, VNode } from 'vue'

import { inject, nextTick, provide, ref, shallowRef, watch } from 'vue'

/** 工作区内由指定表单字段消费的定位路径。 */
export interface WorkspaceDestination {
  fieldKey: string
  path: readonly string[]
}

/** 工作区本地导航；页面持有视图描述，不拷贝节点、选区或编辑历史。 */
interface WorkspacePage {
  key: string
  label: () => string
  render: () => VNode
  returnFocus?: () => void
  valid: () => boolean
}
interface PageFrame extends WorkspacePage {
  scrollTop: number
}
const pagesKey: InjectionKey<ReturnType<typeof createPages>> =
  Symbol('workspace-pages')
function createPages(
  scroll: Ref<HTMLElement | undefined>,
  openCard: (id: string) => Promise<void>,
) {
  const frames = shallowRef<PageFrame[]>([])
  const direction = ref<'back' | 'forward'>('forward')
  const destination = shallowRef<WorkspaceDestination>()
  const selection = shallowRef<WorkspaceDestination>()
  function open(page: WorkspacePage): void {
    if (!page.valid() || frames.value.some((frame) => frame.key === page.key)) {
      return
    }
    const trigger = document.activeElement
    direction.value = 'forward'
    frames.value = [
      ...frames.value,
      {
        ...page,
        returnFocus:
          page.returnFocus ??
          (() => {
            if (trigger instanceof HTMLElement && trigger.isConnected) {
              trigger.focus({ preventScroll: true })
            }
          }),
        scrollTop: scroll.value?.scrollTop ?? 0,
      },
    ]
    void nextTick(() => {
      if (scroll.value) {
        scroll.value.scrollTop = 0
        scroll.value
          .querySelector<HTMLElement>('[data-part="subpage-back"]')
          ?.focus({ preventScroll: true })
      }
    })
  }
  function back(depth = frames.value.length - 1): void {
    const frame = frames.value[depth]
    if (!frame) {
      return
    }
    direction.value = 'back'
    frames.value = frames.value.slice(0, depth)
    void nextTick(() => {
      if (scroll.value) {
        scroll.value.scrollTop = frame.scrollTop
      }
      frame.returnFocus?.()
    })
  }
  function reset(): void {
    frames.value = []
    destination.value = undefined
  }
  watch(
    () => frames.value.findIndex((frame) => !frame.valid()),
    (index) => {
      if (index >= 0) {
        back(index)
      }
    },
  )
  return {
    back,
    destination,
    direction,
    frames,
    open,
    openCard,
    reset,
    selection,
  }
}
export function provideWorkspacePages(
  scroll: Ref<HTMLElement | undefined>,
  openCard: (id: string) => Promise<void>,
) {
  const pages = createPages(scroll, openCard)
  provide(pagesKey, pages)
  return pages
}
export function useWorkspacePages() {
  return inject(pagesKey, undefined)
}

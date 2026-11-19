import type { Ref } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'

import type { Point } from '@/core/geometry'
import type { PageNode } from '@/core/types'
import type { EditorStore } from '@/designer/stores/editor-store'

import { clamp, PX_PER_MM } from '@/core/units'
import { getStageService } from '@/designer/services/stage-service'
import { RULER_THICKNESS_PX, STAGE_PADDING_MM } from '@/designer/stores/types'

export function useStageViewport(options: {
  bannerHeight: Ref<number>
  contentEl: Ref<HTMLElement | null>
  isTemplateEditing: Ref<boolean>
  scrollEl: Ref<HTMLElement | null>
  store: EditorStore
}) {
  const { bannerHeight, contentEl, isTemplateEditing, scrollEl, store } =
    options
  let cursorClient: null | Point = null

  useResizeObserver(scrollEl, () => {
    if (scrollEl.value) {
      store.view.setViewportSize({
        height: scrollEl.value.clientHeight,
        width: scrollEl.value.clientWidth,
      })
    }
  })

  function rulerPadding(): number {
    return store.view.settings.showRulers ? RULER_THICKNESS_PX : 0
  }

  function bannerPadding(): number {
    return isTemplateEditing.value ? bannerHeight.value + 40 : 0
  }

  function onScroll(): void {
    const element = scrollEl.value
    if (element) {
      store.view.setScrollPos({
        left: element.scrollLeft,
        top: element.scrollTop,
      })
      refreshCursorContent()
    }
  }

  function onWheel(event: WheelEvent): void {
    if (!(event.ctrlKey || event.metaKey)) {
      return
    }
    event.preventDefault()
    const element = scrollEl.value
    if (!element) {
      return
    }
    const rect = element.getBoundingClientRect()
    const viewportX = event.clientX - rect.left
    const viewportY = event.clientY - rect.top
    const point = {
      x: (element.scrollLeft + viewportX) / store.view.pxPerMm,
      y: (element.scrollTop + viewportY) / store.view.pxPerMm,
    }
    const zoom = clamp(
      store.view.zoom * Math.exp(-event.deltaY * 0.0018),
      0.05,
      8,
    )
    store.view.setZoom(zoom)
    void nextTick(() =>
      getStageService(store).scrollToContentPoint(
        point,
        viewportX,
        viewportY,
        zoom,
      ),
    )
  }

  function fitToViewport(): void {
    const element = scrollEl.value
    const bounds = store.view.pagesBoundsMm
    if (!element || !bounds) {
      return
    }
    const fitWidth = (bounds.width + STAGE_PADDING_MM * 2) * PX_PER_MM
    const fitHeight = (bounds.height + STAGE_PADDING_MM * 2) * PX_PER_MM
    const width = element.clientWidth - rulerPadding()
    const height = element.clientHeight - rulerPadding() - bannerPadding()
    store.view.setZoom(
      clamp(Math.min(width / fitWidth, height / fitHeight), 0.05, 4),
    )
    void nextTick(() => {
      const scale = store.view.pxPerMm
      element.scrollLeft =
        (bounds.x + bounds.width / 2) * scale +
        rulerPadding() -
        element.clientWidth / 2
      element.scrollTop =
        (bounds.y + bounds.height / 2) * scale +
        rulerPadding() -
        (element.clientHeight + bannerPadding()) / 2
    })
  }

  function zoomReset(): void {
    store.view.setZoom(1)
    void nextTick(() => centerPages(store.page.active, 'instant'))
  }

  function centerPages(
    page?: PageNode,
    behavior: ScrollBehavior = 'smooth',
  ): void {
    const element = scrollEl.value
    const layout = page ? store.view.getLayout(page.id) : null
    const bounds = layout
      ? { ...layout, height: layout.page.height, width: layout.page.width }
      : store.view.pagesBoundsMm
    if (!element || !bounds) {
      return
    }
    element.scrollTo({
      behavior,
      left:
        (bounds.x + bounds.width / 2) * store.view.pxPerMm +
        rulerPadding() -
        element.clientWidth / 2,
      top:
        (bounds.y + bounds.height / 2) * store.view.pxPerMm +
        rulerPadding() -
        element.clientHeight / 2,
    })
  }

  function scrollToPage(page: PageNode): void {
    const layout = store.view.getLayout(page.id)
    if (layout && scrollEl.value) {
      scrollEl.value.scrollTo({
        behavior: 'smooth',
        left: (layout.x - 10) * store.view.pxPerMm,
        top: (layout.y - 10) * store.view.pxPerMm,
      })
    }
  }

  function refreshCursorContent(): void {
    if (!cursorClient) {
      return
    }
    store.view.setCursorContent(
      getStageService(store).contentMmFromClient(
        cursorClient.x,
        cursorClient.y,
        store.view.zoom,
      ),
    )
  }

  function onStagePointerMove(event: PointerEvent): void {
    cursorClient = { x: event.clientX, y: event.clientY }
    refreshCursorContent()
  }

  function onStagePointerLeave(): void {
    cursorClient = null
    store.view.setCursorContent(null)
  }

  watch(
    () => [store.view.zoom, store.view.settings.showRulers],
    refreshCursorContent,
    { flush: 'post' },
  )

  watch(
    () => [
      store.scope.id,
      store.template.editingTemplate?.facingPages,
      bannerHeight.value,
    ],
    () => {
      void nextTick(fitToViewport)
    },
  )

  onMounted(() => {
    getStageService(store).registerStageElements(
      scrollEl.value,
      contentEl.value,
    )
    getStageService(store).registerStageController({
      centerPages,
      fitToViewport,
      scrollToPage,
      zoomReset,
    })
    const element = scrollEl.value
    if (element) {
      store.view.setViewportSize({
        height: element.clientHeight,
        width: element.clientWidth,
      })
    }
  })
  onBeforeUnmount(() => {
    store.view.setViewportSize({ height: 0, width: 0 })
    onStagePointerLeave()
    getStageService(store).registerStageElements(null, null)
    getStageService(store).registerStageController(null)
  })

  return { onScroll, onStagePointerLeave, onStagePointerMove, onWheel }
}

import type { Ref } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'

import type { Point } from '../../../core/geometry'
import type { PageNode } from '../../../core/types'
import type { EditorStore } from '../../stores/editor-store'

import { clamp, PX_PER_MM } from '../../../core/units'
import { getStageService } from '../../services/stage-service'
import { RULER_THICKNESS_PX, STAGE_PADDING_MM } from '../../stores/types'

export function useStageViewport(options: {
  bannerEl: Ref<HTMLElement | null>
  contentEl: Ref<HTMLElement | null>
  scrollEl: Ref<HTMLElement | null>
  store: EditorStore
}) {
  const { bannerEl, contentEl, scrollEl, store } = options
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
    const banner = bannerEl.value
    return banner ? banner.offsetHeight + 40 : 0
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
    zoomTo(store.view.zoom * Math.exp(-event.deltaY * 0.0018), {
      x: viewportX,
      y: viewportY,
    })
  }

  function zoomTo(value: number, anchor?: Point): void {
    const element = scrollEl.value
    if (!element || !contentEl.value) {
      store.view.setZoom(value)
      return
    }
    const inset = rulerPadding()
    const top = inset + bannerPadding()
    const viewport = element.getBoundingClientRect()
    const service = getStageService(store)
    const toContent = (point: Point) =>
      service.contentMmFromClient(
        viewport.left + point.x,
        viewport.top + point.y,
        store.view.zoom,
      )
    let position = anchor ?? {
      x: (inset + element.clientWidth) / 2,
      y: (top + element.clientHeight) / 2,
    }
    let point = toContent(position)
    if (!anchor) {
      const layouts = store.view.pageLayouts
      const active = store.view.getLayout(store.page.activeId) ?? layouts[0]
      const centerOnPage = layouts.some(({ page, x, y }) => {
        return (
          point.x >= x &&
          point.x <= x + page.width &&
          point.y >= y &&
          point.y <= y + page.height
        )
      })
      if (!centerOnPage && active) {
        const start = toContent({ x: inset, y: top })
        const end = toContent({
          x: element.clientWidth,
          y: element.clientHeight,
        })
        const visible = [active, ...layouts].find(({ page, x, y }) => {
          return (
            x < end.x &&
            x + page.width > start.x &&
            y < end.y &&
            y + page.height > start.y
          )
        })
        if (visible) {
          const { page, x, y } = visible
          const visibleCenter = {
            x: (Math.max(x, start.x) + Math.min(x + page.width, end.x)) / 2,
            y: (Math.max(y, start.y) + Math.min(y + page.height, end.y)) / 2,
          }
          position = {
            x: position.x + (visibleCenter.x - point.x) * store.view.pxPerMm,
            y: position.y + (visibleCenter.y - point.y) * store.view.pxPerMm,
          }
          point = visibleCenter
        } else {
          point = {
            x: active.x + active.page.width / 2,
            y: active.y + active.page.height / 2,
          }
        }
      }
    }
    const previousZoom = store.view.zoom
    store.view.setZoom(value)
    if (previousZoom !== store.view.zoom) {
      void nextTick(() =>
        service.scrollToContentPoint(
          point,
          position.x,
          position.y,
          store.view.zoom,
        ),
      )
    }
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
    [
      () => store.history.restoredRevision,
      () => store.scope.id,
      () => store.template.editingTemplate?.facingPages,
    ],
    ([revision], [previousRevision]) => {
      if (revision === previousRevision) {
        fitToViewport()
      }
    },
    { flush: 'post' },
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
      zoomTo,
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

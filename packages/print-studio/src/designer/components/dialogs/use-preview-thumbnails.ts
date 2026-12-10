import type { Ref } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'

import type { PreviewPageSize } from '../../../parser/preview-document'
import type { PreviewPagesSession } from './use-preview-renderer'

import { mmToPx } from '../../../core/units'

const THUMBNAIL_WIDTH = 128
const THUMBNAIL_HEIGHT = 145
const ROW_HEIGHT = 216
const OVERSCAN = 2

interface ThumbnailPage extends PreviewPageSize {
  readonly thumbnail: string
}

/** 侧栏只物化窗口内的缩略图；离屏不保留 iframe 或页面 HTML。 */
export function usePreviewThumbnails(
  list: Readonly<Ref<HTMLElement | null | undefined>>,
  pages: Readonly<Ref<readonly ThumbnailPage[]>>,
  session: Readonly<Ref<PreviewPagesSession | undefined>>,
  currentPage: Readonly<Ref<number>>,
  capture: (error: unknown) => unknown,
) {
  const scrollTop = shallowRef(0)
  const viewportHeight = shallowRef(0)
  const rendered = shallowRef(new Map<number, string>())
  const virtual = computed(() => session.value !== undefined)
  const first = computed(() =>
    virtual.value
      ? Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN)
      : 0,
  )
  const last = computed(() =>
    virtual.value
      ? Math.min(
          pages.value.length,
          Math.ceil((scrollTop.value + viewportHeight.value) / ROW_HEIGHT) +
            OVERSCAN,
        )
      : pages.value.length,
  )
  const visible = computed(() =>
    pages.value.slice(first.value, last.value).map((page, offset) => {
      return { index: first.value + offset, page }
    }),
  )

  function syncScroll() {
    scrollTop.value = list.value?.scrollTop ?? 0
    viewportHeight.value = list.value?.clientHeight ?? 0
  }

  useResizeObserver(list, syncScroll)
  watch(list, syncScroll, { flush: 'post' })
  watch(
    [currentPage, list, virtual],
    () => {
      const element = list.value
      if (!virtual.value || !element || !element.clientHeight) {
        return
      }
      const top = (currentPage.value - 1) * ROW_HEIGHT
      if (top < element.scrollTop) {
        element.scrollTop = top
      } else if (top + ROW_HEIGHT > element.scrollTop + element.clientHeight) {
        element.scrollTop = top + ROW_HEIGHT - element.clientHeight
      }
      syncScroll()
    },
    { flush: 'post' },
  )

  watch(
    session,
    () => {
      rendered.value = new Map()
    },
    { flush: 'sync' },
  )
  watch(
    [first, last, session, list],
    ([start, end, active, element], _, cleanup) => {
      if (!active || !element) {
        return
      }
      const controller = new AbortController()
      cleanup(() => controller.abort())
      rendered.value = new Map(
        [...rendered.value].filter(([i]) => i >= start && i < end),
      )
      void (async () => {
        try {
          for (let index = start; index < end; index++) {
            if (rendered.value.has(index)) {
              continue
            }
            // 可连续滚动，不让整圈缩略图的解析挤在一次更新里。
            await new Promise<void>((resolve) => setTimeout(resolve, 0))
            controller.signal.throwIfAborted()
            const html = await active.source.renderPage(
              index,
              controller.signal,
            )
            controller.signal.throwIfAborted()
            const page = pages.value[index]
            if (!page) {
              return
            }
            const scale = Math.min(
              THUMBNAIL_WIDTH / mmToPx(page.width),
              THUMBNAIL_HEIGHT / mmToPx(page.height),
            )
            const thumbnail = active.source.frameHtml(
              html,
              `html,body {margin:0!important;padding:0!important;overflow:hidden;background:white!important} [data-print-page] {margin:0!important;box-shadow:none!important;zoom:${scale}}`,
            )
            rendered.value = new Map(rendered.value).set(index, thumbnail)
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            await capture(error)
          }
        }
      })()
    },
    { flush: 'post' },
  )

  return {
    bodyStyle: computed(() =>
      virtual.value
        ? {
            height: `${pages.value.length * ROW_HEIGHT}px`,
            position: 'relative' as const,
          }
        : {},
    ),
    paperStyle: computed(() => {
      return {
        '--preview-thumbnail-height': virtual.value
          ? `${THUMBNAIL_HEIGHT}px`
          : undefined,
        '--preview-thumbnail-width': `${THUMBNAIL_WIDTH}px`,
      }
    }),
    rowStyle(index: number) {
      return virtual.value
        ? {
            height: `${ROW_HEIGHT}px`,
            left: '0',
            position: 'absolute' as const,
            top: `${index * ROW_HEIGHT}px`,
          }
        : {}
    },
    src(index: number, page: ThumbnailPage) {
      return session.value ? rendered.value.get(index) : page.thumbnail
    },
    syncScroll,
    virtual,
    visible,
  }
}

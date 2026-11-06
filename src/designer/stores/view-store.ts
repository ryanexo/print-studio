import { defineStore } from 'pinia'
import { computed, reactive, ref, toRefs } from 'vue'

import type { Point, Rect } from '@/core/geometry'
import type { PageNode } from '@/core/types'
import type { CanvasBackgroundId } from '@/designer/ui/canvas-background'

import { unionRects } from '@/core/geometry'
import { clamp, round } from '@/core/units'
import {
  CANVAS_BACKGROUND_PRESETS,
  FALLBACK_CANVAS_COLOR,
  isCanvasBackgroundId,
} from '@/designer/ui/canvas-background'

import type { createDocumentStore } from './document-store'
import type { createSelectionStore } from './selection-store'
import type { createTemplateStore } from './template-store'
import type { PageLayoutMode } from './types'

import { PAGE_GAP_MM, STAGE_MARGIN_MM } from './types'

export function createViewStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  selection: Pick<ReturnType<typeof createSelectionStore>, 'setEditingId'>
  template: Pick<ReturnType<typeof createTemplateStore>, 'editingPage'>
}) {
  return defineStore('editor-view', () => {
    const { data: document } = toRefs(deps.document)
    const { editingPage: templateEditingPage } = toRefs(deps.template)

    const zoom = ref(1)

    const activeTool = ref('select')

    const spacePanning = ref(false)

    const cursorContent = ref<null | Point>(null)

    const scrollPos = ref({ left: 0, top: 0 })

    const viewportSize = ref({ height: 0, width: 0 })

    const marquee = ref<null | { pageId: string; rect: Rect }>(null)

    const snapLines = ref<{ h: number[]; pageId: string; v: number[] }>({
      h: [],
      pageId: '',
      v: [],
    })

    const settings = reactive({
      gridSize: 5,
      /** 锁定全部参考线：禁止拖动 / 拖出新建（同 PS「锁定参考线」） */
      guidesLocked: false,
      /** 多页面排列方式（见 PageLayoutMode） */
      pageLayoutMode: 'vertical' as PageLayoutMode,
      /** 画布数据预览：开启后元素按示例数据解析渲染（绑定表达式替换为示例值） */
      previewWithData: false,
      showGrid: false,
      showGuides: true,
      showRulers: true,
      snapToElements: true,
      snapToGrid: false,
      snapToGuides: true,
    })

    function updateSettings(patch: Partial<typeof settings>): void {
      Object.assign(settings, patch)
    }

    function setSpacePanning(value: boolean): void {
      spacePanning.value = value
    }

    function setCursorContent(point: null | Point): void {
      cursorContent.value = point
    }

    function setScrollPos(position: { left: number; top: number }): void {
      scrollPos.value = position
    }

    function setViewportSize(size: { height: number; width: number }): void {
      viewportSize.value = size
    }

    const CANVAS_BG_KEY = 'print-studio:canvas-background'

    interface CanvasBackgroundPreference {
      customColor: string
      preset: CanvasBackgroundId
    }

    function loadCanvasBackground(): CanvasBackgroundPreference {
      try {
        const raw = localStorage.getItem(CANVAS_BG_KEY)
        if (raw) {
          const data = JSON.parse(raw) as Partial<CanvasBackgroundPreference>
          const color =
            typeof data.customColor === 'string' &&
            data.customColor.trim() !== ''
              ? data.customColor.trim()
              : FALLBACK_CANVAS_COLOR
          if (isCanvasBackgroundId(data.preset)) {
            return { customColor: color, preset: data.preset }
          }
        }
      } catch {
        // 存储损坏时回退默认预设
      }
      return { customColor: FALLBACK_CANVAS_COLOR, preset: 'default' }
    }

    const canvasPreference = ref<CanvasBackgroundPreference>(
      loadCanvasBackground(),
    )

    const canvasBackgroundPreset = computed(() => canvasPreference.value.preset)

    const customCanvasColor = computed(() => canvasPreference.value.customColor)

    const canvasBackground = computed(() => {
      if (canvasPreference.value.preset === 'custom') {
        return canvasPreference.value.customColor
      }
      return (
        CANVAS_BACKGROUND_PRESETS.find(
          (preset) => preset.id === canvasPreference.value.preset,
        )?.color ?? FALLBACK_CANVAS_COLOR
      )
    })

    function setCanvasBackground(
      preset: CanvasBackgroundId,
      customColor?: string,
    ): void {
      canvasPreference.value = {
        customColor:
          preset === 'custom'
            ? (customColor ?? canvasPreference.value.customColor)
            : canvasPreference.value.customColor,
        preset,
      }
      try {
        localStorage.setItem(
          CANVAS_BG_KEY,
          JSON.stringify(canvasPreference.value),
        )
      } catch {
        // 存储失败（隐私模式等）不影响使用
      }
    }

    const pxPerMm = computed(() => (96 / 25.4) * zoom.value)

    const pageLayouts = computed(() => {
      const pages = document.value.pages
      const mode = settings.pageLayoutMode
      const maxWidth = Math.max(...pages.map((page) => page.width), 1)
      const maxHeight = Math.max(...pages.map((page) => page.height), 1)

      if (mode === 'horizontal') {
        // 横向一排：从左到右，纵向相对最高页居中（适合小页面并排查看）
        let x = STAGE_MARGIN_MM
        return pages.map((page) => {
          const layout = {
            page,
            x,
            y: STAGE_MARGIN_MM + (maxHeight - page.height) / 2,
          }
          x += page.width + PAGE_GAP_MM
          return layout
        })
      }

      if (mode === 'grid') {
        // 网格：列数 = ceil(√页数)，行列单元格取最大页尺寸，页在单元格内居中
        const columns = Math.max(1, Math.ceil(Math.sqrt(pages.length)))
        return pages.map((page, index) => {
          const column = index % columns
          const row = Math.floor(index / columns)
          return {
            page,
            x:
              STAGE_MARGIN_MM +
              column * (maxWidth + PAGE_GAP_MM) +
              (maxWidth - page.width) / 2,
            y:
              STAGE_MARGIN_MM +
              row * (maxHeight + PAGE_GAP_MM) +
              (maxHeight - page.height) / 2,
          }
        })
      }

      // 纵向堆叠（默认）
      let y = STAGE_MARGIN_MM
      return pages.map((page) => {
        const layout = {
          page,
          x: STAGE_MARGIN_MM + (maxWidth - page.width) / 2,
          y,
        }
        y += page.height + PAGE_GAP_MM
        return layout
      })
    })

    const layoutByPageId = computed(() => {
      return new Map(
        pageLayouts.value.map((layout) => [layout.page.id, layout]),
      )
    })

    /**
     * 模板编辑画布布局：单个模板容器置于舞台边距处（与画布渲染一致），
     * 供 getLayout 兜底——画布交互（创建 / 移动 / 框选等）按布局换算毫米坐标。
     */
    const templateEditingLayout = computed<null | {
      page: PageNode
      x: number
      y: number
    }>(() => {
      const page = templateEditingPage.value
      if (!page) {
        return null
      }
      return { page, x: STAGE_MARGIN_MM, y: STAGE_MARGIN_MM }
    })

    const getLayout = computed(() => {
      return function getLayout(pageId: string) {
        return (
          layoutByPageId.value.get(pageId) ??
          (templateEditingLayout.value?.page.id === pageId
            ? templateEditingLayout.value
            : undefined)
        )
      }
    })

    const contentSizeMm = computed(() => {
      const layouts = pageLayouts.value
      if (layouts.length === 0) {
        return { height: STAGE_MARGIN_MM * 2, width: STAGE_MARGIN_MM * 2 }
      }
      const rightEdge = Math.max(
        ...layouts.map((layout) => layout.x + layout.page.width),
      )
      const bottomEdge = Math.max(
        ...layouts.map((layout) => layout.y + layout.page.height),
      )
      return {
        height: bottomEdge + STAGE_MARGIN_MM,
        width: rightEdge + STAGE_MARGIN_MM,
      }
    })

    const pagesBoundsMm = computed<null | Rect>(() => {
      const layouts = pageLayouts.value
      if (layouts.length === 0) {
        return null
      }
      return unionRects(
        layouts.map((layout) => {
          return {
            height: layout.page.height,
            width: layout.page.width,
            x: layout.x,
            y: layout.y,
          }
        }),
      )
    })

    function setTool(tool: string): void {
      activeTool.value = tool
      if (tool !== 'select') {
        deps.selection.setEditingId(null)
      }
    }

    function setZoom(value: number): void {
      zoom.value = clamp(round(value, 4), 0.05, 8)
    }
    function setMarquee(value: typeof marquee.value): void {
      marquee.value = value
    }

    function setSnapLines(value: typeof snapLines.value): void {
      snapLines.value = value
    }

    return {
      activeTool,
      canvasBackground,
      canvasBackgroundPreset,
      contentSizeMm,
      cursorContent,
      customCanvasColor,
      getLayout,
      marquee,
      pageLayouts,
      pagesBoundsMm,
      pxPerMm,
      scrollPos,
      setCanvasBackground,
      setCursorContent,
      setMarquee,
      setScrollPos,
      setSnapLines,
      setSpacePanning,
      settings,
      setTool,
      setViewportSize,
      setZoom,
      snapLines,
      spacePanning,
      templateEditingLayout,
      updateSettings,
      viewportSize,
      zoom,
    }
  })()
}

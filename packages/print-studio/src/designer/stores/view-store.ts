import { defineStore } from 'pinia'
import { computed, reactive, ref, toRefs } from 'vue'

import type { Point, Rect } from '@/core/geometry'
import type { PreferenceStorage } from '@/designer-types'
import type { CanvasBackgroundId } from '@/designer/config/canvas-background'

import { globalToLocal, localToGlobal } from '@/core/coordinate-space'
import { unionRects } from '@/core/geometry'
import { clamp, round } from '@/core/units'
import {
  CANVAS_BACKGROUND_PRESETS,
  FALLBACK_CANVAS_COLOR,
  isCanvasBackgroundId,
} from '@/designer/config/canvas-background'

import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { AlignPanelState, GuideDragState, PageLayoutMode } from './types'

import { PAGE_GAP_MM, RULER_THICKNESS_PX, STAGE_MARGIN_MM } from './types'

export function createViewStore(deps: {
  persistPreferences?: boolean
  preferenceStorage?: PreferenceStorage
  scope: Pick<
    ReturnType<typeof createScopeStore>,
    'layoutMode' | 'pageGap' | 'pages'
  >
  selection: Pick<ReturnType<typeof createSelectionStore>, 'setEditingId'>
}) {
  return defineStore('editor-view', () => {
    const { layoutMode, pageGap, pages: scopePages } = toRefs(deps.scope)

    const zoom = ref(1)

    const activeTool = ref('select')

    const spacePanning = ref(false)

    const cursorContent = ref<null | Point>(null)

    const scrollPos = ref({ left: 0, top: 0 })

    const viewportSize = ref({ height: 0, width: 0 })

    const marquee = ref<null | { pageId: string; rect: Rect }>(null)

    /** 拖拽期间由画布级图层呈现的参考线。 */
    const draggingGuide = ref<GuideDragState | null>(null)

    const snapLines = ref<{ h: number[]; pageId: string; v: number[] }>({
      h: [],
      pageId: '',
      v: [],
    })

    const settings = reactive({
      clickToCreate: false,
      gridSize: 5,
      /** 锁定全部参考线：禁止拖动 / 拖出新建（同 PS「锁定参考线」） */
      guidesLocked: false,
      /** 多页面排列方式（见 PageLayoutMode） */
      pageLayoutMode: 'vertical' as PageLayoutMode,
      /** 画布数据预览：开启后元素按示例数据解析渲染（绑定表达式替换为示例值） */
      previewWithData: false,
      showGrid: false,
      showGuides: true,
      showMargins: true,
      showRulers: true,
      snapToElements: true,
      snapToGrid: false,
      snapToGuides: true,
      snapToMargins: true,
    })

    /** 对齐面板的临时选项：对齐基准与固定间距（null 为自动间距）；关键对象在选区中 */
    const alignPanel = reactive<AlignPanelState>({
      spacing: null,
      target: 'selection',
    })

    function updateSettings(patch: Partial<typeof settings>): void {
      Object.assign(settings, patch)
    }

    function updateAlignPanel(patch: Partial<AlignPanelState>): void {
      Object.assign(alignPanel, patch)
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
        let raw: null | string = null
        if (deps.persistPreferences !== false) {
          raw = deps.preferenceStorage
            ? deps.preferenceStorage.get(CANVAS_BG_KEY)
            : localStorage.getItem(CANVAS_BG_KEY)
        }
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

    function restorePreferences(): void {
      canvasPreference.value = loadCanvasBackground()
    }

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
      if (deps.persistPreferences === false) {
        return
      }
      if (deps.preferenceStorage) {
        deps.preferenceStorage.set(
          CANVAS_BG_KEY,
          JSON.stringify(canvasPreference.value),
        )
        return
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

    const viewportCenter = computed<Point | undefined>(() => {
      const { height, width } = viewportSize.value
      const ruler = settings.showRulers ? RULER_THICKNESS_PX : 0
      if (width <= ruler || height <= ruler) {
        return undefined
      }

      return {
        x: (scrollPos.value.left + (width - ruler) / 2) / pxPerMm.value,
        y: (scrollPos.value.top + (height - ruler) / 2) / pxPerMm.value,
      }
    })

    const autoPageLayouts = computed(() => {
      const pages = scopePages.value
      const mode = layoutMode.value ?? settings.pageLayoutMode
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
          x += page.width + (pageGap.value ?? PAGE_GAP_MM)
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

    /** 页面全局位置：显式 `page.position` 优先，否则取自动布局 */
    const pageLayouts = computed(() => {
      return autoPageLayouts.value.map((layout) => {
        const position = layout.page.position
        return position ? { ...layout, x: position.x, y: position.y } : layout
      })
    })

    const layoutByPageId = computed(() => {
      return new Map(
        pageLayouts.value.map((layout) => [layout.page.id, layout]),
      )
    })

    const getLayout = computed(() => {
      return function getLayout(pageId: string) {
        return layoutByPageId.value.get(pageId)
      }
    })

    /** 页面左上角的全局位置（局部坐标系原点）；页面不在当前范围时为 undefined */
    const originOf = computed(() => {
      return function originOf(pageId: string): Point | undefined {
        const layout = layoutByPageId.value.get(pageId)
        return layout ? { x: layout.x, y: layout.y } : undefined
      }
    })

    /** 全局 → 页面局部坐标 */
    const toLocal = computed(() => {
      return function toLocal(pageId: string, point: Point): Point | undefined {
        const origin = originOf.value(pageId)
        return origin ? globalToLocal(origin, point) : undefined
      }
    })

    /** 页面局部 → 全局坐标 */
    const toGlobal = computed(() => {
      return function toGlobal(
        pageId: string,
        point: Point,
      ): Point | undefined {
        const origin = originOf.value(pageId)
        return origin ? localToGlobal(origin, point) : undefined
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

    function setDraggingGuide(value: typeof draggingGuide.value): void {
      draggingGuide.value = value
    }

    function setSnapLines(value: typeof snapLines.value): void {
      snapLines.value = value
    }

    return {
      activeTool,
      alignPanel,
      canvasBackground,
      canvasBackgroundPreset,
      contentSizeMm,
      cursorContent,
      customCanvasColor,
      draggingGuide,
      getLayout,
      marquee,
      originOf,
      pageLayouts,
      pagesBoundsMm,
      pxPerMm,
      restorePreferences,
      scrollPos,
      setCanvasBackground,
      setCursorContent,
      setDraggingGuide,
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
      toGlobal,
      toLocal,
      updateAlignPanel,
      updateSettings,
      viewportCenter,
      viewportSize,
      zoom,
    }
  })()
}

/**
 * 编辑器状态仓库：文档数据、选区、视图（缩放/工具/光标）、历史记录、
 * 剪贴板、参考线、页面与元素操作。设计器全部组件共享这一份状态。
 *
 * 历史记录采用快照方式：每次提交把 { name, pages } 序列化入栈，
 * 拖拽等连续操作期间以 transient 方式修改，结束后统一 pushHistory。
 */

import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'

import type { Point, Rect } from '@/core/geometry'
import type {
  DataSource,
  ElementNode,
  Guide,
  PageNode,
  PrintDocument,
  RepeatGroup,
} from '@/core/types'
import type { CanvasBackgroundId } from '@/designer/ui/canvas-background'
import type { ContextMenuItem } from '@/designer/ui/menu-types'

import {
  cloneElement,
  createElement,
  createId,
  createPage,
  createSeedDocument,
  deserializeDocument,
  findElement,
} from '@/core/document-model'
import { rotatedAabb, translateNodePatch, unionRects } from '@/core/geometry'
import { clamp, round } from '@/core/units'
import {
  CANVAS_BACKGROUND_PRESETS,
  FALLBACK_CANVAS_COLOR,
  isCanvasBackgroundId,
} from '@/designer/ui/canvas-background'

const STORAGE_KEY = 'print-studio:document'
const HISTORY_LIMIT = 100
/** 页面在舞台上的间距与四周留白（mm） */
export const PAGE_GAP_MM = 15
export const STAGE_PADDING_MM = 40
/** 画布四周的空白留白（mm）：画布天生巨大，无需等内容溢出即可任意滚动（如 AI/PS 的 pasteboard） */
export const STAGE_MARGIN_MM = 500

export interface ToastItem {
  id: number
  kind: 'error' | 'info' | 'success'
  text: string
}

export interface DialogState {
  /** repeat 对话框：要编辑的循环区块 id（缺省 = 新建模式） */
  groupId?: string
  /** guide 对话框：要编辑的参考线 id（缺省 = 新建模式） */
  guideId?: string
  name:
    | 'canvas-color'
    | 'datasource'
    | 'element'
    | 'guide'
    | 'page'
    | 'preview'
    | 'repeat'
    | null
  pageId?: string
}

export type AlignMode =
  'bottom' | 'hcenter' | 'left' | 'right' | 'top' | 'vcenter'

/** 页面在舞台上的排列方式：纵向堆叠 / 横向一排 / 网格（自动换行） */
export type PageLayoutMode = 'grid' | 'horizontal' | 'vertical'

function loadInitialDocument(): PrintDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const { document: doc, skippedTypes } = deserializeDocument(
        JSON.parse(raw),
      )
      if (skippedTypes.length > 0) {
        console.warn(
          `[editor] 以下元素类型未注册，已跳过: ${skippedTypes.join(', ')}`,
        )
      }
      return doc
    }
  } catch (error) {
    console.warn('[editor] 自动保存的文档无法恢复，已重置', error)
  }
  return createSeedDocument()
}

export const useEditorStore = defineStore('editor', () => {
  /* ---------------- 文档状态 ---------------- */
  const document = ref<PrintDocument>(loadInitialDocument())
  const activePageId = ref('')
  const selectionIds = ref<string[]>([])
  /** 当前选中参考线 id（单条删除用，同 PS 选中参考线后按 Delete）；null = 未选中 */
  const selectedGuideId = ref<null | string>(null)
  const hoverId = ref<null | string>(null)
  const editingId = ref<null | string>(null)
  /** 创建工具拖拽过程中的临时元素 */
  const draftElement = ref<ElementNode | null>(null)
  const draftPageId = ref('')

  /* ---------------- 视图状态 ---------------- */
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

  /* ---------------- UI 状态 ---------------- */
  const contextMenu = ref<{
    items: ContextMenuItem[]
    open: boolean
    x: number
    y: number
  }>({
    items: [],
    open: false,
    x: 0,
    y: 0,
  })
  const activeDialog = ref<DialogState>({ name: null })
  const toasts = ref<ToastItem[]>([])

  /* ---------------- 面板布局（宽度记忆在 localStorage，与文档无关） ---------------- */
  const PANEL_WIDTH_KEY = 'print-studio:panel-width'
  const PANEL_WIDTH_MIN = 240
  const PANEL_WIDTH_MAX = 560
  const PANEL_WIDTH_DEFAULT = 264

  function loadPanelWidth(): number {
    try {
      const value = Number(localStorage.getItem(PANEL_WIDTH_KEY))
      return Number.isFinite(value) && value > 0
        ? clamp(value, PANEL_WIDTH_MIN, PANEL_WIDTH_MAX)
        : PANEL_WIDTH_DEFAULT
    } catch {
      return PANEL_WIDTH_DEFAULT
    }
  }

  const rightPanelWidth = ref(loadPanelWidth())

  function setRightPanelWidth(value: number): void {
    rightPanelWidth.value = Math.round(
      clamp(value, PANEL_WIDTH_MIN, PANEL_WIDTH_MAX),
    )
    try {
      localStorage.setItem(PANEL_WIDTH_KEY, String(rightPanelWidth.value))
    } catch {
      // 存储失败（隐私模式等）不影响使用
    }
  }

  /* ---------------- 画布背景（页面外虚无区域颜色，PS pasteboard 偏好；记忆在 localStorage，与文档无关） ---------------- */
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
          typeof data.customColor === 'string' && data.customColor.trim() !== ''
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

  /** 解析后的最终 CSS 颜色值（预设查表；custom 用用户颜色） */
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

  /** 切换画布背景预设（custom 需携带自定义颜色），并持久化偏好 */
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

  /* ---------------- 剪贴板 ---------------- */
  const clipboard = ref<ElementNode[]>([])

  /* ---------------- 历史 ---------------- */
  let historyStack: string[] = []
  // historyIndex 必须是响应式的：canUndo/canRedo 及撤销按钮状态依赖它
  const historyIndex = ref(-1)
  const canUndo = computed(() => historyIndex.value > 0)
  const canRedo = computed(() => historyIndex.value < historyStack.length - 1)

  function snapshot(): string {
    return JSON.stringify({
      dataSources: document.value.dataSources ?? [],
      name: document.value.name,
      pages: document.value.pages,
      repeatGroups: document.value.repeatGroups ?? [],
    })
  }

  /** 同键连续操作（方向键连按）在该窗口期内合并为一步 */
  const HISTORY_COALESCE_MS = 800
  let lastCoalesceKey: null | string = null
  let lastCoalesceAt = 0

  function pushHistory(options: { coalesce?: string } = {}): void {
    const now = Date.now()
    if (
      options.coalesce !== undefined &&
      options.coalesce === lastCoalesceKey &&
      now - lastCoalesceAt < HISTORY_COALESCE_MS &&
      historyIndex.value === historyStack.length - 1
    ) {
      // 连续同键操作：替换栈顶快照而不是新增，撤销一次回到连按前
      historyStack[historyIndex.value] = snapshot()
      lastCoalesceAt = now
      return
    }
    lastCoalesceKey = options.coalesce ?? null
    lastCoalesceAt = now
    historyStack = historyStack.slice(0, historyIndex.value + 1)
    historyStack.push(snapshot())
    if (historyStack.length > HISTORY_LIMIT) {
      historyStack.shift()
    }
    historyIndex.value = historyStack.length - 1
  }

  function applySnapshot(json: string): void {
    const data = JSON.parse(json) as {
      dataSources?: DataSource[]
      name: string
      pages: PageNode[]
      repeatGroups?: RepeatGroup[]
    }
    document.value = {
      dataSources: data.dataSources ?? [],
      name: data.name,
      pages: data.pages,
      repeatGroups: data.repeatGroups ?? [],
      version: document.value.version,
    }
    selectionIds.value = []
    hoverId.value = null
    editingId.value = null
    draftElement.value = null
    if (!document.value.pages.some((page) => page.id === activePageId.value)) {
      activePageId.value = document.value.pages[0]?.id ?? ''
    }
  }

  function undo(): void {
    if (!canUndo.value) {
      return
    }
    historyIndex.value -= 1
    applySnapshot(historyStack[historyIndex.value])
  }

  function redo(): void {
    if (!canRedo.value) {
      return
    }
    historyIndex.value += 1
    applySnapshot(historyStack[historyIndex.value])
  }

  /* ---------------- 计算属性 ---------------- */
  const pxPerMm = computed(() => (96 / 25.4) * zoom.value)

  const activePage = computed<PageNode>(() => {
    return (
      document.value.pages.find((page) => page.id === activePageId.value) ??
      document.value.pages[0]
    )
  })

  /** 每页在舞台内容空间中的布局（mm），按排列方式计算，同尺寸页面相互对齐居中 */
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

  /** 全部页面的并集包围盒（内容空间 mm）——“适应窗口”等以页面为准，而非整个画布 */
  const pagesBoundsMm = computed<null | Rect>(() => {
    const layouts = pageLayouts.value
    if (layouts.length === 0) {
      return null
    }
    return unionRects(
      layouts.map((layout) => ({
        height: layout.page.height,
        width: layout.page.width,
        x: layout.x,
        y: layout.y,
      })),
    )
  })

  const selectedNodes = computed<ElementNode[]>(() => {
    const nodes: ElementNode[] = []
    for (const page of document.value.pages) {
      for (const node of page.elements) {
        if (selectionIds.value.includes(node.id)) {
          nodes.push(node)
        }
      }
    }
    return nodes
  })

  /** 选中元素的联合包围盒（页面坐标系）；跨页选中时以第一个节点所在页为准 */
  const selectionBounds = computed<null | Rect>(() => {
    const nodes = selectedNodes.value
    if (nodes.length === 0) {
      return null
    }
    return unionRects(
      nodes.map((node) =>
        rotatedAabb(
          { height: node.height, width: node.width, x: node.x, y: node.y },
          node.rotation,
        ),
      ),
    )
  })

  /* ---------------- 自动保存 ---------------- */
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    document,
    () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(document.value))
        } catch {
          // 存储失败（空间不足等）不影响编辑
        }
      }, 600)
    },
    { deep: true },
  )

  /* ---------------- 工具与视图 ---------------- */
  function setTool(tool: string): void {
    activeTool.value = tool
    if (tool !== 'select') {
      editingId.value = null
    }
  }

  function setZoom(value: number): void {
    zoom.value = clamp(round(value, 4), 0.05, 8)
  }

  function toast(text: string, kind: ToastItem['kind'] = 'info'): void {
    const id = Date.now() + Math.random()
    toasts.value.push({ id, kind, text })
    setTimeout(() => {
      toasts.value = toasts.value.filter((item) => item.id !== id)
    }, 3200)
  }

  function openContextMenu(
    clientX: number,
    clientY: number,
    items: ContextMenuItem[],
  ): void {
    contextMenu.value = { items, open: true, x: clientX, y: clientY }
  }

  function closeContextMenu(): void {
    contextMenu.value = { ...contextMenu.value, open: false }
  }

  function openDialog(
    name: DialogState['name'],
    pageId?: string,
    groupId?: string,
    guideId?: string,
  ): void {
    activeDialog.value = { groupId, guideId, name, pageId }
  }

  function closeDialog(): void {
    activeDialog.value = { name: null }
  }

  /* ---------------- 查找 ---------------- */
  function getNodeById(
    id: string,
  ): null | { index: number; node: ElementNode; page: PageNode } {
    return findElement(document.value, id)
  }

  /* ---------------- 选择 ---------------- */
  function selectIds(ids: string[], additive = false): void {
    if (additive) {
      const set = new Set(selectionIds.value)
      for (const id of ids) {
        if (set.has(id)) {
          set.delete(id)
        } else {
          set.add(id)
        }
      }
      selectionIds.value = [...set]
    } else {
      selectionIds.value = [...ids]
    }
    if (selectionIds.value.length > 0) {
      editingId.value = null
    }
  }

  function clearSelection(): void {
    selectionIds.value = []
    selectedGuideId.value = null
  }

  function selectAll(): void {
    const page = activePage.value
    if (!page) {
      return
    }
    selectionIds.value = page.elements
      .filter((node) => node.visible && !node.locked)
      .map((node) => node.id)
  }

  /** 选中的参考线及其所在页；未选中或参考线已被删除 / 撤销时为 null */
  const selectedGuide = computed<null | { guide: Guide; page: PageNode }>(
    () => {
      const id = selectedGuideId.value
      if (!id) {
        return null
      }
      for (const page of document.value.pages) {
        const guide = page.guides.find((item) => item.id === id)
        if (guide) {
          return { guide, page }
        }
      }
      return null
    },
  )

  /** 选中 / 取消选中参考线（传 null 取消）；参考线与元素选择互斥（同 PS：选中即清空元素选区） */
  function selectGuide(guideId: null | string): void {
    selectedGuideId.value = guideId
    if (guideId) {
      selectionIds.value = []
      editingId.value = null
    }
  }

  // 参考线选中与元素选择互斥：任何路径写入元素选区（框选实时赋值、粘贴、副本等）都取消参考线选中
  watch(selectionIds, (ids) => {
    if (ids.length > 0) {
      selectedGuideId.value = null
    }
  })
  // 选中的参考线被删除 / 清除 / 撤销后自动清空选中，保持 id 不悬空
  watch(selectedGuide, (value) => {
    if (selectedGuideId.value && !value) {
      selectedGuideId.value = null
    }
  })

  /* ---------------- 元素增删改 ---------------- */
  function addElement(
    type: string,
    overrides: Partial<ElementNode> = {},
    pageId?: string,
  ): ElementNode | null {
    const page =
      (pageId
        ? document.value.pages.find((item) => item.id === pageId)
        : activePage.value) ?? activePage.value
    if (!page) {
      return null
    }
    let node: ElementNode
    try {
      node = createElement(type, overrides)
    } catch {
      return null
    }
    page.elements.push(node)
    pushHistory()
    return node
  }

  /** 拖拽创建的临时元素转正 */
  function commitDraft(): ElementNode | null {
    const draft = draftElement.value
    if (!draft || !draftPageId.value) {
      draftElement.value = null
      return null
    }
    const page = document.value.pages.find(
      (item) => item.id === draftPageId.value,
    )
    draftElement.value = null
    draftPageId.value = ''
    if (!page) {
      return null
    }
    page.elements.push(draft)
    selectionIds.value = [draft.id]
    pushHistory()
    return draft
  }

  function updateNode(
    id: string,
    patch: Partial<ElementNode>,
    options: { history?: boolean } = {},
  ): void {
    const found = getNodeById(id)
    if (!found || found.node.locked) {
      return
    }
    Object.assign(found.node, patch)
    if (options.history) {
      pushHistory()
    }
  }

  function updateProps(
    id: string,
    patch: Record<string, unknown>,
    options: { history?: boolean } = {},
  ): void {
    const found = getNodeById(id)
    if (!found || found.node.locked) {
      return
    }
    found.node.props = { ...found.node.props, ...patch }
    if (options.history) {
      pushHistory()
    }
  }

  function removeIds(ids: string[]): void {
    if (ids.length === 0) {
      return
    }
    const idSet = new Set(ids)
    for (const page of document.value.pages) {
      page.elements = page.elements.filter((node) => !idSet.has(node.id))
    }
    // 从循环区块中剔除被删元素，区块成员为空时一并移除
    if (document.value.repeatGroups?.length) {
      document.value.repeatGroups = document.value.repeatGroups
        .map((group) => ({
          ...group,
          elementIds: group.elementIds.filter((id) => !idSet.has(id)),
        }))
        .filter((group) => group.elementIds.length > 0)
    }
    selectionIds.value = selectionIds.value.filter((id) => !idSet.has(id))
    editingId.value = null
    pushHistory()
  }

  function removeSelection(): void {
    removeIds(
      selectionIds.value.filter((id) => {
        const found = getNodeById(id)
        return found ? !found.node.locked : false
      }),
    )
  }

  function duplicateNodes(ids: string[]): void {
    const created: string[] = []
    for (const id of ids) {
      const found = getNodeById(id)
      if (!found) {
        continue
      }
      const clone = cloneElement(found.node)
      clone.id = createId('el')
      clone.name = `${found.node.name} 副本`
      Object.assign(clone, translateNodePatch(clone, 3, 3))
      found.page.elements.push(clone)
      created.push(clone.id)
    }
    if (created.length > 0) {
      selectionIds.value = created
      pushHistory()
    }
  }

  function copySelection(): void {
    const nodes = selectedNodes.value.filter((node) => !node.locked)
    if (nodes.length === 0) {
      return
    }
    clipboard.value = nodes.map((node) => cloneElement(node))
    toast(`已复制 ${nodes.length} 个元素`)
  }

  function cutSelection(): void {
    copySelection()
    removeSelection()
  }

  function pasteClipboard(): void {
    if (clipboard.value.length === 0) {
      return
    }
    const page = activePage.value
    if (!page) {
      return
    }
    const created: string[] = []
    for (const source of clipboard.value) {
      const clone = cloneElement(source)
      clone.id = createId('el')
      // translateNodePatch：点驱动元素（线）连带平移顶点
      Object.assign(clone, translateNodePatch(clone, 3, 3))
      page.elements.push(clone)
      created.push(clone.id)
    }
    selectionIds.value = created
    pushHistory()
    toast(`已粘贴 ${created.length} 个元素`, 'success')
  }

  function nudgeSelection(dx: number, dy: number): void {
    const nodes = selectedNodes.value.filter((node) => !node.locked)
    if (nodes.length === 0) {
      return
    }
    for (const node of nodes) {
      // translateNodePatch：点驱动元素（线）连带平移顶点
      Object.assign(node, translateNodePatch(node, dx, dy))
    }
    // 同一选区的连按合并为一步历史，避免灌满撤销栈
    pushHistory({ coalesce: `nudge:${nodes.map((node) => node.id).join(',')}` })
  }

  /* ---------------- 层级操作 ---------------- */
  /**
   * 按图层面板的显示位置移动元素（显示索引 0 = 最顶层）。
   * 语义：先从显示序列移除该元素，再插入到目标位置（目标位置已按
   * 移除造成的偏移修正），最后反转写回 elements（索引 0 = 最底层）。
   */
  function moveElementByDisplayIndex(
    pageId: string,
    nodeId: string,
    targetDisplayIndex: number,
  ): void {
    const page = document.value.pages.find((item) => item.id === pageId)
    if (!page) {
      return
    }
    const fromElementsIndex = page.elements.findIndex(
      (node) => node.id === nodeId,
    )
    if (fromElementsIndex < 0) {
      return
    }
    const display = [...page.elements].reverse()
    const fromDisplay = display.findIndex((node) => node.id === nodeId)
    const [node] = display.splice(fromDisplay, 1)
    let insertAt = targetDisplayIndex
    if (fromDisplay < insertAt) {
      insertAt -= 1
    }
    display.splice(clamp(insertAt, 0, display.length), 0, node)
    page.elements = display.reverse()
    pushHistory()
  }

  function reorderSelection(offset: number): void {
    const first = selectedNodes.value[0]
    const found = first ? getNodeById(first.id) : null
    if (!found) {
      return
    }
    for (const node of [...selectedNodes.value].reverse()) {
      const location = getNodeById(node.id)
      if (!location) {
        continue
      }
      const target = clamp(
        location.index + offset,
        0,
        location.page.elements.length - 1,
      )
      moveElementToSilent(location.page.id, node.id, target)
    }
    pushHistory()
  }

  function sendSelectionTo(edge: 'back' | 'front'): void {
    const found = selectedNodes.value[0]
      ? getNodeById(selectedNodes.value[0].id)
      : null
    if (!found) {
      return
    }
    const ordered =
      edge === 'front'
        ? [...selectedNodes.value].reverse()
        : [...selectedNodes.value]
    for (const node of ordered) {
      const location = getNodeById(node.id)
      if (!location) {
        continue
      }
      moveElementToSilent(
        location.page.id,
        node.id,
        edge === 'front' ? location.page.elements.length - 1 : 0,
      )
    }
    pushHistory()
  }

  /** 历史由调用方统一提交的内部移动。toIndex 为移动后元素在 elements 中的最终下标 */
  function moveElementToSilent(
    pageId: string,
    nodeId: string,
    toIndex: number,
  ): void {
    const page = document.value.pages.find((item) => item.id === pageId)
    if (!page) {
      return
    }
    const from = page.elements.findIndex((node) => node.id === nodeId)
    if (from < 0) {
      return
    }
    const [node] = page.elements.splice(from, 1)
    page.elements.splice(clamp(toIndex, 0, page.elements.length), 0, node)
  }

  function toggleNodeFlag(id: string, flag: 'locked' | 'visible'): void {
    const found = getNodeById(id)
    if (!found) {
      return
    }
    found.node[flag] = !found.node[flag]
    if (flag === 'locked' && found.node.locked) {
      selectionIds.value = selectionIds.value.filter((item) => item !== id)
    }
    pushHistory()
  }

  function renameElement(id: string, name: string): void {
    const found = getNodeById(id)
    if (!found || !name.trim()) {
      return
    }
    found.node.name = name.trim()
    pushHistory()
  }

  /* ---------------- 对齐与分布 ---------------- */
  function alignSelection(mode: AlignMode): void {
    const nodes = selectedNodes.value.filter((node) => !node.locked)
    if (nodes.length === 0) {
      return
    }
    const page = getNodeById(nodes[0].id)?.page
    if (!page) {
      return
    }
    const bounds = unionRects(
      nodes.map((node) =>
        rotatedAabb(
          { height: node.height, width: node.width, x: node.x, y: node.y },
          node.rotation,
        ),
      ),
    )
    if (!bounds) {
      return
    }
    const usePage = nodes.length === 1
    const targetLeft = usePage ? 0 : bounds.x
    const targetRight = usePage ? page.width : bounds.x + bounds.width
    const targetTop = usePage ? 0 : bounds.y
    const targetBottom = usePage ? page.height : bounds.y + bounds.height

    for (const node of nodes) {
      const aabb = rotatedAabb(
        { height: node.height, width: node.width, x: node.x, y: node.y },
        node.rotation,
      )
      // 平移量入补丁助手：点驱动元素（线）连带平移顶点
      if (mode === 'left') {
        Object.assign(node, translateNodePatch(node, targetLeft - aabb.x, 0))
      } else if (mode === 'hcenter') {
        Object.assign(
          node,
          translateNodePatch(
            node,
            (targetLeft + targetRight) / 2 - (aabb.x + aabb.width / 2),
            0,
          ),
        )
      } else if (mode === 'right') {
        Object.assign(
          node,
          translateNodePatch(node, targetRight - (aabb.x + aabb.width), 0),
        )
      } else if (mode === 'top') {
        Object.assign(node, translateNodePatch(node, 0, targetTop - aabb.y))
      } else if (mode === 'vcenter') {
        Object.assign(
          node,
          translateNodePatch(
            node,
            0,
            (targetTop + targetBottom) / 2 - (aabb.y + aabb.height / 2),
          ),
        )
      } else if (mode === 'bottom') {
        Object.assign(
          node,
          translateNodePatch(node, 0, targetBottom - (aabb.y + aabb.height)),
        )
      }
    }
    pushHistory()
  }

  function distributeSelection(axis: 'h' | 'v'): void {
    const nodes = selectedNodes.value.filter((node) => !node.locked)
    if (nodes.length < 3) {
      toast('至少选择 3 个元素才能分布')
      return
    }
    const page = getNodeById(nodes[0].id)?.page
    if (!page) {
      return
    }
    const boxes = nodes.map((node) => ({
      aabb: rotatedAabb(
        { height: node.height, width: node.width, x: node.x, y: node.y },
        node.rotation,
      ),
      node,
    }))
    const key = axis === 'h' ? 'x' : 'y'
    boxes.sort((a, b) => a.aabb[key] - b.aabb[key])
    const first = boxes[0]
    const last = boxes[boxes.length - 1]
    const firstCenter =
      axis === 'h'
        ? first.aabb.x + first.aabb.width / 2
        : first.aabb.y + first.aabb.height / 2
    const lastCenter =
      axis === 'h'
        ? last.aabb.x + last.aabb.width / 2
        : last.aabb.y + last.aabb.height / 2
    const step = (lastCenter - firstCenter) / (boxes.length - 1)
    for (const [index, box] of boxes.entries()) {
      if (index === 0 || index === boxes.length - 1) {
        continue
      }
      const targetCenter = firstCenter + step * index
      // 平移量入补丁助手：点驱动元素（线）连带平移顶点
      if (axis === 'h') {
        Object.assign(
          box.node,
          translateNodePatch(
            box.node,
            targetCenter - (box.aabb.x + box.aabb.width / 2),
            0,
          ),
        )
      } else {
        Object.assign(
          box.node,
          translateNodePatch(
            box.node,
            0,
            targetCenter - (box.aabb.y + box.aabb.height / 2),
          ),
        )
      }
    }
    pushHistory()
  }

  /* ---------------- 页面操作 ---------------- */
  function setActivePage(id: string): void {
    activePageId.value = id
  }

  function addPage(
    width: number,
    height: number,
    name?: string,
    overrides: Partial<
      Pick<PageNode, 'background' | 'height' | 'name' | 'width'>
    > = {},
  ): void {
    const page = createPage(
      width,
      height,
      name ?? `页面 ${document.value.pages.length + 1}`,
      overrides,
    )
    document.value.pages.push(page)
    activePageId.value = page.id
    pushHistory()
  }

  function copyPage(pageId: string): void {
    const index = document.value.pages.findIndex((page) => page.id === pageId)
    if (index < 0) {
      return
    }
    const source = document.value.pages[index]
    const clone: PageNode = {
      background: source.background,
      elements: source.elements.map((node) => ({
        ...cloneElement(node),
        id: createId('el'),
      })),
      guides: source.guides.map((guide) => ({
        ...guide,
        id: createId('guide'),
      })),
      height: source.height,
      id: createId('page'),
      name: `${source.name} 副本`,
      width: source.width,
    }
    document.value.pages.splice(index + 1, 0, clone)
    activePageId.value = clone.id
    pushHistory()
  }

  function removePage(pageId: string): void {
    if (document.value.pages.length <= 1) {
      toast('至少保留一个页面')
      return
    }
    const index = document.value.pages.findIndex((page) => page.id === pageId)
    if (index < 0) {
      return
    }
    document.value.pages.splice(index, 1)
    if (activePageId.value === pageId) {
      activePageId.value = document.value.pages[Math.max(0, index - 1)].id
    }
    pushHistory()
  }

  function updatePage(
    pageId: string,
    patch: Partial<Pick<PageNode, 'background' | 'height' | 'name' | 'width'>>,
  ): void {
    const page = document.value.pages.find((item) => item.id === pageId)
    if (!page) {
      return
    }
    Object.assign(page, patch)
    pushHistory()
  }

  /* ---------------- 参考线 ---------------- */
  function addGuide(
    pageId: string,
    orientation: Guide['orientation'],
    position: number,
  ): Guide {
    const page = document.value.pages.find((item) => item.id === pageId)
    const guide: Guide = {
      id: createId('guide'),
      orientation,
      position: round(position),
    }
    page?.guides.push(guide)
    return guide
  }

  function moveGuide(pageId: string, guideId: string, position: number): void {
    const page = document.value.pages.find((item) => item.id === pageId)
    const guide = page?.guides.find((item) => item.id === guideId)
    if (guide) {
      guide.position = round(position)
    }
  }

  function removeGuide(pageId: string, guideId: string): void {
    const page = document.value.pages.find((item) => item.id === pageId)
    if (page) {
      page.guides = page.guides.filter((item) => item.id !== guideId)
    }
  }

  function clearGuides(pageId?: string): void {
    for (const page of document.value.pages) {
      if (!pageId || page.id === pageId) {
        page.guides = []
      }
    }
    pushHistory()
  }

  /* ---------------- 文档级操作 ---------------- */
  function newDocument(): void {
    document.value = createSeedDocument()
    document.value.pages[0].elements = []
    document.value.pages[0].name = '页面 1'
    selectionIds.value = []
    activePageId.value = document.value.pages[0].id
    pushHistory()
    toast('已新建空白文档')
  }

  function loadDocumentJson(json: string): void {
    const { document: doc, skippedTypes } = deserializeDocument(
      JSON.parse(json),
    )
    document.value = doc
    selectionIds.value = []
    activePageId.value = doc.pages[0].id
    historyStack = []
    historyIndex.value = -1
    pushHistory()
    if (skippedTypes.length > 0) {
      toast(`以下元素类型未注册，已跳过: ${skippedTypes.join(', ')}`, 'error')
    } else {
      toast(`已打开文档「${doc.name}」`, 'success')
    }
  }

  function renameDocument(name: string): void {
    if (name.trim()) {
      document.value.name = name.trim()
    }
  }

  /* ---------------- 数据源 ---------------- */
  /** 新增或更新（按 key 匹配）数据源 */
  function upsertDataSource(source: DataSource): void {
    const sources =
      document.value.dataSources ?? (document.value.dataSources = [])
    const index = sources.findIndex((item) => item.key === source.key)
    if (index >= 0) {
      sources.splice(index, 1, source)
    } else {
      sources.push(source)
    }
    pushHistory()
  }

  function removeDataSource(key: string): void {
    const sources = document.value.dataSources
    if (!sources) {
      return
    }
    document.value.dataSources = sources.filter((item) => item.key !== key)
    pushHistory()
  }

  /* ---------------- 循环区块 ---------------- */
  function getGroupById(id: string): RepeatGroup | undefined {
    return document.value.repeatGroups?.find((group) => group.id === id)
  }

  /** 元素所属的循环区块（一个元素最多属于一个区块） */
  function findGroupByElementId(elementId: string): RepeatGroup | undefined {
    return document.value.repeatGroups?.find((group) =>
      group.elementIds.includes(elementId),
    )
  }

  /** 当前选中集合恰好构成某个区块的成员时返回该区块（属性面板显示区块设置） */
  const selectionGroup = computed<null | RepeatGroup>(() => {
    if (selectionIds.value.length === 0) {
      return null
    }
    const groups = document.value.repeatGroups ?? []
    return (
      groups.find(
        (group) =>
          group.elementIds.length === selectionIds.value.length &&
          group.elementIds.every((id) => selectionIds.value.includes(id)),
      ) ?? null
    )
  })

  /** 当前页的循环区块（画布标识用） */
  const activePageGroups = computed<RepeatGroup[]>(() => {
    const groups = document.value.repeatGroups ?? []
    return groups.filter((group) => group.pageId === activePageId.value)
  })

  function createRepeatGroup(
    pageId: string,
    elementIds: string[],
  ): null | RepeatGroup {
    const page = document.value.pages.find((item) => item.id === pageId)
    if (!page || elementIds.length === 0) {
      return null
    }
    if (!document.value.repeatGroups) {
      document.value.repeatGroups = []
    }
    const existing = elementIds
      .map((id) => findGroupByElementId(id))
      .filter(Boolean) as RepeatGroup[]
    if (existing.length > 0) {
      toast(
        `选中的元素已属于区块「${[...new Set(existing.map((item) => item.name))].join('、')}」，请先解除原区块`,
      )
      return null
    }
    const group: RepeatGroup = {
      collection: '',
      columns: 2,
      direction: 'vertical',
      elementIds: [...elementIds],
      gapX: 2,
      gapY: 2,
      id: createId('group'),
      name: `循环区块 ${document.value.repeatGroups.length + 1}`,
      pageId,
    }
    document.value.repeatGroups.push(group)
    selectionIds.value = [...elementIds]
    pushHistory()
    return group
  }

  function updateRepeatGroup(
    id: string,
    patch: Partial<Omit<RepeatGroup, 'id' | 'pageId'>>,
  ): void {
    const group = getGroupById(id)
    if (!group) {
      return
    }
    Object.assign(group, patch)
    pushHistory()
  }

  /** 解除区块（保留元素本身），可选择同时删除成员元素 */
  function removeRepeatGroup(id: string, deleteElements = false): void {
    const group = getGroupById(id)
    if (!group) {
      return
    }
    document.value.repeatGroups = (document.value.repeatGroups ?? []).filter(
      (item) => item.id !== id,
    )
    if (deleteElements) {
      removeIds(group.elementIds)
      return
    }
    pushHistory()
  }

  // 初始快照
  activePageId.value = document.value.pages[0]?.id ?? ''
  pushHistory()

  return {
    activeDialog,
    activePage,
    activePageGroups,
    activePageId,
    activeTool,
    addElement,
    addGuide,
    addPage,
    alignSelection,
    canRedo,
    canUndo,
    canvasBackground,
    canvasBackgroundPreset,
    clearGuides,
    clearSelection,
    clipboard,
    closeContextMenu,
    closeDialog,
    commitDraft,
    contentSizeMm,
    contextMenu,
    copyPage,
    copySelection,
    createRepeatGroup,
    cursorContent,
    customCanvasColor,
    cutSelection,
    distributeSelection,
    document,
    draftElement,
    draftPageId,
    duplicateNodes,
    editingId,
    findGroupByElementId,
    getGroupById,
    getNodeById,
    hoverId,
    loadDocumentJson,
    marquee,
    moveElementByDisplayIndex,
    moveGuide,
    newDocument,
    nudgeSelection,
    openContextMenu,
    openDialog,
    pageLayouts,
    pagesBoundsMm,
    pasteClipboard,
    pushHistory,
    pxPerMm,
    redo,
    removeDataSource,
    removeGuide,
    removeIds,
    removePage,
    removeRepeatGroup,
    removeSelection,
    renameDocument,
    renameElement,
    reorderSelection,
    rightPanelWidth,
    scrollPos,
    selectAll,
    selectedGuide,
    selectedGuideId,
    selectedNodes,
    selectGuide,
    selectIds,
    selectionBounds,
    selectionGroup,
    selectionIds,
    sendSelectionTo,
    setActivePage,
    setCanvasBackground,
    setRightPanelWidth,
    settings,
    setTool,
    setZoom,
    snapLines,
    spacePanning,
    toast,
    toasts,
    toggleNodeFlag,
    undo,
    updateNode,
    updatePage,
    updateProps,
    updateRepeatGroup,
    upsertDataSource,
    viewportSize,
    zoom,
  }
})

import type { AlignTarget } from '../../core/align'
import type { DesignerDialogName } from '../../core/events'
import type {
  DataSource,
  ElementLayoutPatch,
  PageNode,
  PrintDocument,
} from '../../core/types'

/** 编辑器主题外观；`'system'` 跟随宿主系统。 */
export type ThemeMode = 'dark' | 'light' | 'system'

/**
 * 设计器 UI 状态的恢复快照：会话恢复时还原属性面板、对话框等界面状态。
 */
export interface UiRestoreState {
  /** 字段的数据绑定编辑状态 */
  binding?: { field: string; nodeId: string; path: string }
  /** 停靠列宽 */
  column?: number
  /** 数据源编辑器的草稿状态 */
  dataSource?: {
    draft: DataSource
    replacement: boolean
    sampleJson: string
    saved: boolean
    tab: 'basic' | 'sample' | 'schema'
  }
  /** 打开中的对话框状态 */
  dialog?: DialogState
  /** 激活的菜单 */
  menu?: string
  /** 属性面板激活的分区 */
  section?: string
  /** `select` 字段的搜索关键词 */
  select?: string
  /** 激活的页签 */
  tab?: string
  /** 字段编辑值 */
  values?: Record<string, unknown>
}

/**
 * 布局规则：元素被移动或重塑后计算应跟随调整的布局补丁。
 * 跟随块等布局关系经 layout store 的 `register` 注册规则接入。
 */
export type LayoutRule = (
  document: PrintDocument,
  movedElementIds: readonly string[],
  reshapedElementIds: readonly string[],
) => ElementLayoutPatch[]

/** 标尺厚度（px）。 */
export const RULER_THICKNESS_PX = 20

/** 画板上相邻页面之间的间距（mm）。 */
export const PAGE_GAP_MM = 15

/** 画板内容相对舞台边缘的内边距（mm）。 */
export const STAGE_PADDING_MM = 40

/** 舞台可平移的外边距（mm）。 */
export const STAGE_MARGIN_MM = 500

/** 全局通知条目。 */
export interface ToastItem {
  id: number
  kind: 'error' | 'info' | 'success'
  text: string
}

/** 导出进度对话框的状态。 */
export interface ExportDialogState {
  completed: boolean
  format: 'html' | 'pdf'
  minimized: boolean
}

/** 对话框会话绑定的编辑上下文快照，用于会话期间校验上下文是否仍有效。 */
export interface EditingContext {
  dialogContextId: number
  pageId: string
  selectionIds: string[]
  targetTemplateId: string
  templateId: null | string
}

/** 对话框名称，取值见 {@link DesignerDialogName} 的非空成员。 */
export type DialogName = NonNullable<DesignerDialogName>

/** 对话框被中止的原因。 */
export type DialogAbortReason =
  | 'context-changed'
  | 'context-ended'
  | 'disposed'
  | 'document-changed'
  | 'invalid-context'
  | 'replaced'

/** 对话框的结束结果：确认、取消或被中止（附原因）。 */
export type DialogResult =
  | { reason: DialogAbortReason; status: 'aborted' }
  | { status: 'cancelled' }
  | { status: 'confirmed'; value?: unknown }

/** 打开中的对话框句柄：会话 id 与结束结果 Promise。 */
export interface DialogContextHandle {
  id: number
  result: Promise<DialogResult>
}

/** 一次对话框会话：对话框状态及其绑定的目标元素。 */
export interface DialogSession {
  dialog: DialogState & { name: DialogName }
  /** 单选目标元素 id */
  elementId?: string
  /** 多选目标元素 id */
  elementIds?: string[]
  id: number
}

export interface DialogState {
  /** apply-template 对话框：预设的模板 id（从模板行"应用范围"进入时携带） */
  applyTemplateTemplateId?: string
  /** repeat 对话框：要编辑的循环区块 id（缺省 = 新建模式） */
  groupId?: string
  /** guide 对话框：要编辑的参考线 id（缺省 = 新建模式） */
  guideId?: string
  name: DesignerDialogName
  /** apply-template 对话框：预设的目标页 id（范围起止均指向该页） */
  pageId?: string
  /** preview 对话框使用的外部打印数据 */
  previewInput?: Record<string, unknown>
}

/** 面板缺省宽度（px）。 */
export const PANEL_WIDTH_DEFAULT = 320
/** 面板最小宽度（px）。 */
export const PANEL_WIDTH_MIN = 240
/** 面板最大宽度（px）。 */
export const PANEL_WIDTH_MAX = 560
/** 停靠栏最小宽度（px）。 */
export const PANEL_RAIL_MIN = 36
/** 停靠栏缺省宽度（px）。 */
export const PANEL_RAIL_DEFAULT = 112
/** 面板组最小高度（px）。 */
export const PANEL_GROUP_HEIGHT_MIN = 120

/** 页面面板的视图切换。 */
export type PagesPanelView = 'pages' | 'templates'

/** 面板组：一组以页签方式共存的面板。 */
export interface PanelGroup {
  activeId: string
  collapsed?: boolean
  height?: number
  id: string
  panelIds: string[]
  weight: number
}

/** 面板停靠列：容纳若干面板组的布局单元，可悬浮。 */
export interface PanelColumn {
  collapsed: boolean
  floating: boolean
  groups: PanelGroup[]
  height: number
  id: string
  railWidth: number
  width: number
  x: number
  y: number
}

/** 面板布局的持久化结构。 */
export interface PanelLayout {
  columns: PanelColumn[]
  version: 1
}

/** 面板拖拽放置的目标位置。 */
export interface PanelDropTarget {
  columnId?: string
  groupId?: string
  panelId?: string
  placement:
    'after' | 'before' | 'bottom' | 'float' | 'left' | 'right' | 'tab' | 'top'
  x?: number
  y?: number
}

/** 面板拖拽进行中的状态。 */
export interface PanelDragState {
  columnId: string
  groupId?: string
  panelId?: string
  sectionHeight?: number
  target: null | PanelDropTarget
  x: number
  y: number
}

export type { AlignMode } from '../../core/align'

/** 对齐面板选项；spacing 为 null 时自动计算间距，关键对象由选区提供。 */
export interface AlignPanelState {
  spacing: null | number
  target: AlignTarget
}

/** 画板页面排布模式。 */
export type PageLayoutMode = 'grid' | 'horizontal' | 'vertical'

/** 正在拖拽的参考线定位。 */
export interface GuideDragState {
  guideId: string
  pageId: string
}

/**
 * 修改动作的选项：`transient: true` 表示临时修改（拖拽、连续输入等中间态），
 * 动作不提交历史；操作完成后由调用方统一执行 `store.history.commit()`。
 */
export interface MutationOptions {
  transient?: boolean
}

/** 元素查询的过滤条件；未声明的维度不做过滤。 */
export interface ElementQueryOptions {
  locked?: boolean
  visible?: boolean
}

/** 页面编辑补丁：页面设置对话框可修改的字段。 */
export type EditingPagePatch = Partial<
  Pick<PageNode, 'background' | 'height' | 'margins' | 'name' | 'width'>
>

/** 编辑范围：普通文档或页面模板编辑态下的一组可编辑页面。 */
export interface EditingScope {
  activeId: string
  id: string
  layoutMode?: PageLayoutMode
  pageGap?: number
  pages: PageNode[]
}

/** 编辑范围提供者：向 scope store 注册一个可切换的编辑范围。 */
export interface EditingScopeProvider {
  activate: (pageId: string) => void
  resolve: () => EditingScope | undefined
  updatePage: (pageId: string, patch: EditingPagePatch) => void
}

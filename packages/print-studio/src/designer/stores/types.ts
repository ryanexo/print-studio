import type { AlignTarget } from '../../core/align'
import type { DesignerDialogName, DesignerToastKind } from '../../core/events'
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
  /** 字段的数据绑定编辑状态。 */
  binding?: {
    /** 正在编辑绑定的字段键名。 */
    field: string
    /** 目标元素 ID。 */
    nodeId: string
    /** 当前绑定路径。 */
    path: string
  }
  /** 停靠列宽（px）。 */
  column?: number
  /** 数据源编辑器的草稿状态。 */
  dataSource?: {
    /** 当前编辑中的数据源草稿。 */
    draft: DataSource
    /** 是否处于替换已有数据源的模式。 */
    replacement: boolean
    /** 示例数据编辑器中的原始 JSON 字符串。 */
    sampleJson: string
    /** 草稿是否已保存提交。 */
    saved: boolean
    /** 数据源对话框当前激活的页签。 */
    tab: 'basic' | 'sample' | 'schema'
  }
  /** 打开中的对话框状态。 */
  dialog?: DialogState
  /** 当前激活的菜单标识。 */
  menu?: string
  /** 属性面板当前激活或展开的分区标题。 */
  section?: string
  /** `select` 字段的搜索关键词。 */
  select?: string
  /** 当前激活的页签标识。 */
  tab?: string
  /** 表单字段的暂存编辑值映射。 */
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
  /** 通知条目的递增唯一标识。 */
  id: number
  /** 通知类型：`'info'` 提示、`'success'` 成功或 `'error'` 错误。 */
  kind: DesignerToastKind
  /** 通知正文文案。 */
  text: string
}

/** 导出进度对话框的状态。 */
export interface ExportDialogState {
  /** 本次导出任务是否已完成。 */
  completed: boolean
  /** 当前导出的目标格式（`'html'` 或 `'pdf'`）。 */
  format: 'html' | 'pdf'
  /** 导出进度对话框是否处于最小化状态。 */
  minimized: boolean
}

/** 对话框会话绑定的编辑上下文快照，用于会话期间校验上下文是否仍有效。 */
export interface EditingContext {
  /** 关联的对话框会话 ID。 */
  dialogContextId: number
  /** 进入会话时的活动页面 ID。 */
  pageId: string
  /** 进入会话时的选中元素 ID 列表。 */
  selectionIds: string[]
  /** 会话目标关联的页面模板 ID。 */
  targetTemplateId: string
  /** 进入会话时正在编辑的页面模板 ID；普通页面编辑态为 `null`。 */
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
  | {
      /** 对话框被中止的具体原因。 */
      reason: DialogAbortReason
      /** 结果状态：异常或上下文切换导致中止。 */
      status: 'aborted'
    }
  | {
      /** 结果状态：用户主动取消关闭。 */
      status: 'cancelled'
    }
  | {
      /** 结果状态：用户确认提交。 */
      status: 'confirmed'
      /** 确认提交时附带的返回值。 */
      value?: unknown
    }

/** 打开中的对话框句柄：会话 ID 与结束结果 Promise。 */
export interface DialogContextHandle {
  /** 本次对话框会话的唯一标识。 */
  id: number
  /** 对话框关闭或中止时兑现的结果 Promise。 */
  result: Promise<DialogResult>
}

/** 一次对话框会话：对话框状态及其绑定的目标元素。 */
export interface DialogSession {
  /** 当前打开的对话框状态（保证 `name` 非空）。 */
  dialog: {
    /** 当前打开的对话框名称。 */
    name: DialogName
  } & DialogState
  /** 单选目标元素 ID。 */
  elementId?: string
  /** 多选目标元素 ID 列表。 */
  elementIds?: string[]
  /** 本次对话框会话的唯一标识。 */
  id: number
}

/** 对话框打开参数与当前状态。 */
export interface DialogState {
  /** `apply-template` 对话框：预设的模板 ID（从模板行「应用范围」进入时携带）。 */
  applyTemplateTemplateId?: string
  /** `repeat` 对话框：要编辑的循环区块 ID（省略时为新建模式）。 */
  groupId?: string
  /** `guide` 对话框：要编辑的参考线 ID（省略时为新建模式）。 */
  guideId?: string
  /** 当前打开的对话框名称；`null` 表示无对话框打开。 */
  name: DesignerDialogName
  /** `apply-template` 或页面相关对话框预设的目标页面 ID。 */
  pageId?: string
  /** `preview` 对话框使用的外部打印数据。 */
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
  /** 当前组内激活的面板 ID。 */
  activeId: string
  /** 该面板组是否处于折叠状态。 */
  collapsed?: boolean
  /** 面板组在悬浮或显式调整后的高度（px）。 */
  height?: number
  /** 面板组唯一标识。 */
  id: string
  /** 该面板组包含的面板 ID 列表（按页签顺序）。 */
  panelIds: string[]
  /** 面板组在所属停靠列中的纵向高度占比权重。 */
  weight: number
}

/** 面板停靠列：容纳若干面板组的布局单元，可悬浮。 */
export interface PanelColumn {
  /** 是否折叠为窄停靠栏（仅显示图标/短标签）。 */
  collapsed: boolean
  /** 是否为独立悬浮窗口列（而非贴边停靠列）。 */
  floating: boolean
  /** 列内自上而下排列的面板组列表。 */
  groups: PanelGroup[]
  /** 悬浮状态下的窗口高度（px）。 */
  height: number
  /** 停靠列唯一标识。 */
  id: string
  /** 折叠为停靠栏时的宽度（px）。 */
  railWidth: number
  /** 展开状态下的列宽（px）。 */
  width: number
  /** 悬浮状态下的左上角水平坐标（px）。 */
  x: number
  /** 悬浮状态下的左上角垂直坐标（px）。 */
  y: number
}

/** 面板布局的持久化结构。 */
export interface PanelLayout {
  /** 当前所有停靠列与悬浮列配置。 */
  columns: PanelColumn[]
  /** 面板布局数据结构版本号（固定为 `1`）。 */
  version: 1
}

/** 面板拖拽放置的目标位置。 */
export interface PanelDropTarget {
  /** 目标停靠列 ID。 */
  columnId?: string
  /** 目标面板组 ID。 */
  groupId?: string
  /** 目标参照面板 ID。 */
  panelId?: string
  /** 放置方式：插在前后、上下左右拆分、合并为页签或转为悬浮窗口。 */
  placement:
    'after' | 'before' | 'bottom' | 'float' | 'left' | 'right' | 'tab' | 'top'
  /** 转为悬浮窗口时的目标 X 坐标（px）。 */
  x?: number
  /** 转为悬浮窗口时的目标 Y 坐标（px）。 */
  y?: number
}

/** 面板拖拽进行中的状态。 */
export interface PanelDragState {
  /** 被拖拽源所在的停靠列 ID。 */
  columnId: string
  /** 拖拽整组面板时的源面板组 ID。 */
  groupId?: string
  /** 拖拽单个面板页签时的源面板 ID。 */
  panelId?: string
  /** 拖拽预览占位区域的高度（px）。 */
  sectionHeight?: number
  /** 当前命中的放置目标；未命中时为 `null`。 */
  target: null | PanelDropTarget
  /** 当前指针水平坐标（px）。 */
  x: number
  /** 当前指针垂直坐标（px）。 */
  y: number
}

export type { AlignMode } from '../../core/align'

/** 对齐面板选项；`spacing` 为 `null` 时自动计算间距，关键对象由选区提供。 */
export interface AlignPanelState {
  /** 分布间距的固定值（mm）；为 `null` 时自动均分可用间距。 */
  spacing: null | number
  /** 对齐与分布的参照目标（选区、页面或关键对象）。 */
  target: AlignTarget
}

/** 画板页面排布模式。 */
export type PageLayoutMode = 'grid' | 'horizontal' | 'vertical'

/** 正在拖拽的参考线定位。 */
export interface GuideDragState {
  /** 正在拖拽的参考线 ID。 */
  guideId: string
  /** 参考线所属页面 ID。 */
  pageId: string
}

/**
 * 修改动作的选项：`transient: true` 表示临时修改（拖拽、连续输入等中间态），
 * 动作不提交历史；操作完成后由调用方统一执行 `store.history.commit()`。
 */
export interface MutationOptions {
  /** 是否为临时修改（跳过入历史栈，等待后续统一 `commit`）。 */
  transient?: boolean
}

/** 元素查询的过滤条件；未声明的维度不做过滤。 */
export interface ElementQueryOptions {
  /** 仅匹配指定锁定状态的元素。 */
  locked?: boolean
  /** 仅匹配指定可见状态的元素。 */
  visible?: boolean
}

/** 页面编辑补丁：页面设置对话框可修改的字段。 */
export type EditingPagePatch = Partial<
  Pick<PageNode, 'background' | 'height' | 'margins' | 'name' | 'width'>
>

/** 编辑范围：普通文档或页面模板编辑态下的一组可编辑页面。 */
export interface EditingScope {
  /** 当前范围内激活的页面 ID。 */
  activeId: string
  /** 编辑范围唯一标识（如文档范围或模板 ID）。 */
  id: string
  /** 该范围强制或建议的页面排布模式。 */
  layoutMode?: PageLayoutMode
  /** 该范围页面间的间距（mm）。 */
  pageGap?: number
  /** 当前范围内展示的全部页面节点。 */
  pages: PageNode[]
}

/** 编辑范围提供者：向 scope store 注册一个可切换的编辑范围。 */
export interface EditingScopeProvider {
  /** 将指定页面设为当前编辑范围内的活动页。 */
  activate: (pageId: string) => void
  /** 解析当前生效的编辑范围；当前范围未激活时返回 `undefined`。 */
  resolve: () => EditingScope | undefined
  /** 以补丁更新当前编辑范围内指定页面的属性。 */
  updatePage: (pageId: string, patch: EditingPagePatch) => void
}

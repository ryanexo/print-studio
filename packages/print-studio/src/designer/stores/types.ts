import type { AlignTarget } from '@/core/align'
import type { DesignerDialogName } from '@/core/events'
import type {
  DataSource,
  ElementLayoutPatch,
  PageNode,
  PrintDocument,
} from '@/core/types'

export type ThemeMode = 'dark' | 'light' | 'system'

export interface UiRestoreState {
  binding?: { field: string; nodeId: string; path: string }
  column?: number
  dataSource?: {
    draft: DataSource
    replacement: boolean
    sampleJson: string
    saved: boolean
    tab: 'basic' | 'sample' | 'schema'
  }
  dialog?: DialogState
  menu?: string
  section?: string
  select?: string
  tab?: string
  values?: Record<string, unknown>
}

export type LayoutRule = (
  document: PrintDocument,
  movedElementIds: readonly string[],
  reshapedElementIds: readonly string[],
) => ElementLayoutPatch[]

export const RULER_THICKNESS_PX = 20

export const PAGE_GAP_MM = 15

export const STAGE_PADDING_MM = 40

export const STAGE_MARGIN_MM = 500

export interface ToastItem {
  id: number
  kind: 'error' | 'info' | 'success'
  text: string
}

export interface ExportDialogState {
  completed: boolean
  format: 'html' | 'pdf'
  minimized: boolean
}

export interface EditingContext {
  dialogContextId: number
  pageId: string
  selectionIds: string[]
  targetTemplateId: string
  templateId: null | string
}

export type DialogName = NonNullable<DesignerDialogName>

export type DialogAbortReason =
  | 'context-changed'
  | 'context-ended'
  | 'disposed'
  | 'document-changed'
  | 'invalid-context'
  | 'replaced'

export type DialogResult =
  | { reason: DialogAbortReason; status: 'aborted' }
  | { status: 'cancelled' }
  | { status: 'confirmed'; value?: unknown }

export interface DialogContextHandle {
  id: number
  result: Promise<DialogResult>
}

export interface DialogSession {
  dialog: DialogState & { name: DialogName }
  elementId?: string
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

export const PANEL_WIDTH_DEFAULT = 320
export const PANEL_WIDTH_MIN = 240
export const PANEL_WIDTH_MAX = 560
export const PANEL_RAIL_MIN = 36
export const PANEL_RAIL_DEFAULT = 112
export const PANEL_GROUP_HEIGHT_MIN = 120
export const PANEL_GROUP_HEIGHT_MAX = 2000

export type PagesPanelView = 'pages' | 'templates'

export interface PanelGroup {
  activeId: string
  collapsed?: boolean
  height?: number
  id: string
  panelIds: string[]
  weight: number
}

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

export interface PanelLayout {
  columns: PanelColumn[]
  version: 1
}

export interface PanelDropTarget {
  columnId?: string
  groupId?: string
  panelId?: string
  placement:
    'after' | 'before' | 'bottom' | 'float' | 'left' | 'right' | 'tab' | 'top'
  x?: number
  y?: number
}

export interface PanelDragState {
  columnId: string
  groupId?: string
  panelId?: string
  sectionHeight?: number
  target: null | PanelDropTarget
  x: number
  y: number
}

export type { AlignMode } from '@/core/align'

/** 对齐面板选项；spacing 为 null 时自动计算间距，关键对象由选区提供。 */
export interface AlignPanelState {
  spacing: null | number
  target: AlignTarget
}

export type PageLayoutMode = 'grid' | 'horizontal' | 'vertical'

export interface GuideDragState {
  guideId: string
  pageId: string
}

export interface MutationOptions {
  transient?: boolean
}

export interface ElementQueryOptions {
  locked?: boolean
  visible?: boolean
}

export type EditingPagePatch = Partial<
  Pick<PageNode, 'background' | 'height' | 'margins' | 'name' | 'width'>
>

export interface EditingScope {
  activeId: string
  id: string
  layoutMode?: PageLayoutMode
  pageGap?: number
  pages: PageNode[]
}

export interface EditingScopeProvider {
  activate: (pageId: string) => void
  resolve: () => EditingScope | undefined
  updatePage: (pageId: string, patch: EditingPagePatch) => void
}

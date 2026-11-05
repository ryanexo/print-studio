export const PAGE_GAP_MM = 15

export const STAGE_PADDING_MM = 40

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

export type PageLayoutMode = 'grid' | 'horizontal' | 'vertical'

export interface MutationOptions {
  transient?: boolean
}

export interface ElementQueryOptions {
  locked?: boolean
  visible?: boolean
}

/**
 * 设计器事件总线：基于 mitt 的强类型事件层，是全局扩展体系的"神经中枢"。
 *
 * 事件目录 DesignerEventMap 声明了全部语义事件；任何模块（尤其是插件）都可以
 * 通过 on() 监听、由驱动层（store-event-bindings / pointer-drag / 命令注册表）
 * 负责发射。事件发射点集中在一处，store 与组件保持零侵入。
 *
 * 额外提供两类兜底：
 * - `'*'` 通配监听：收到所有事件（日志 / 调试 / 桥接外部系统）；
 * - `action:<name>` 模板事件：未来新增的任意 store action 自动获得事件，
 *   监听方无需等待事件目录更新。
 */

import mitt from 'mitt'

import type { AlignMode, SpacingDirection } from './align'
import type {
  DataSource,
  ElementGroup,
  ElementNode,
  FollowBlock,
  Guide,
  PageNode,
  PageTemplate,
  RepeatGroup,
} from './types'

/* ---------------- 事件 payload 结构类型 ---------------- */

/** 与 store.view.settings 结构一致（结构化兼容，避免 core 反向依赖 designer） */
export interface DesignerSettings {
  clickToCreate: boolean
  gridSize: number
  /** 锁定全部参考线：禁止拖动 / 拖出新建 */
  guidesLocked: boolean
  /** 多页面排列方式：纵向堆叠 / 横向一排 / 网格 */
  pageLayoutMode: 'grid' | 'horizontal' | 'vertical'
  previewWithData: boolean
  showGrid: boolean
  showGuides: boolean
  showMargins: boolean
  showRulers: boolean
  snapToElements: boolean
  snapToGrid: boolean
  snapToGuides: boolean
  snapToMargins: boolean
}

export type DesignerDialogName =
  | 'apply-template'
  | 'canvas-color'
  | 'datasource'
  | 'element'
  | 'follow'
  | 'follow-join'
  | 'follow-manager'
  | 'guide'
  | 'new-document'
  | 'page'
  | 'preview'
  | 'repeat'
  | 'repeat-manager'
  | 'template-library'
  | null

export interface DesignerDialogState {
  /** repeat 对话框：要编辑的循环区块 id（缺省 = 新建模式） */
  groupId?: string
  /** guide 对话框：要编辑的参考线 id（缺省 = 新建模式） */
  guideId?: string
  name: DesignerDialogName
  pageId?: string
  returnDialog?: 'follow-manager' | 'repeat-manager'
}

export type DesignerToastKind = 'error' | 'info' | 'success'

export type { AlignMode } from './align'

/** `action:<name>` 泛化事件的 payload：任意 store action 的调用记录 */
export interface StoreActionEvent {
  args: unknown[]
  /** 带领域的 action 名称，如 'element.add' */
  name: string
  result: unknown
}

/** 无 payload 事件的空对象类型 */
export type EmptyEvent = Record<string, never>

/* ---------------- 事件目录 ---------------- */

/**
 * 设计器全局事件目录。命名约定：`<域>:<动作>`。
 * 子 store 的 action 会自动发 `action:<子域>.<动作>`（见 StoreActionEvent）。
 */
export type DesignerEventMap = {
  'action:failed': {
    args: unknown[]
    error: unknown
    name: string
    result: undefined
  }
  /** 画布（页面外虚无区域）背景色变化：preset 为预设 id（'custom' 表示自定义），color 为最终 CSS 颜色值 */
  'canvas:background-changed': { color: string; preset: string }
  /* 剪贴板 */
  'clipboard:copied': { nodes: ElementNode[] }
  'clipboard:cut': { nodes: ElementNode[] }
  'clipboard:pasted': { nodes: ElementNode[] }
  'command:after': { args: unknown[]; id: string }
  /* 命令 / 插件（系统层） */
  'command:before': { args: unknown[]; id: string }
  'command:error': { error: unknown; id: string }

  'command:unknown': { id: string }
  /** 命令注册表内容变化（注册 / 注销 / 替换），菜单与快捷键索引据此重建 */
  'commands:changed': EmptyEvent
  'context-menu:closed': EmptyEvent

  'context-menu:opened': { x: number; y: number }
  'datasource:removed': { key: string }
  /* 数据 */
  'datasource:upserted': { source: DataSource }
  'dialog:closed': EmptyEvent
  /* UI */
  'dialog:opened': { dialog: DesignerDialogState }
  /* 文档 */
  /** 任意文档数据变更（页面 / 元素 / 数据源 / 循环区块，含拖拽中间态） */
  'document:changed': EmptyEvent
  'document:loaded': { skippedTypes?: string[] }
  'document:new': EmptyEvent
  'document:renamed': { name: string }
  'drag:end': { moved: boolean; tag: string }
  /** tag 标识交互种类：move / resize / rotate / marquee / create / guide */
  'drag:start': { tag: string }

  'editing:changed': { id: null | string }
  'element-group:created': { group: ElementGroup }
  'element-group:removed': { deleteElements: boolean; id: string }
  'element-group:updated': {
    id: string
    patch: Partial<Omit<ElementGroup, 'id' | 'pageId'>>
  }
  /* 元素 */
  'element:added': { node: ElementNode; pageId: string }

  'element:aligned': { mode: AlignMode }
  'element:distributed': { mode: AlignMode }
  'element:duplicated': { sourceIds: string[]; sourceNodes: ElementNode[] }
  'element:flags-changed': { id: string; locked: boolean; visible: boolean }
  'element:nudged': { deltaX: number; deltaY: number }

  'element:removed': { ids: string[]; nodes: ElementNode[] }
  'element:renamed': { id: string; name: string }

  'element:reordered': { nodeId?: string; pageId?: string }
  'element:spacingDistributed': { direction: SpacingDirection }
  /** transient = 拖拽 / 输入等连续中间态（未入历史） */
  'element:updated': {
    node: ElementNode | null
    patch: Record<string, unknown>
    transient: boolean
  }

  'elements:changed': EmptyEvent
  'follow-block:created': { block: FollowBlock }
  'follow-block:removed': { id: string }
  'follow-block:updated': { id: string; patch: Partial<FollowBlock> }
  /* 参考线 */
  'guide:added': { guide: Guide; pageId: string }

  'guide:cleared': { pageId?: string }
  'guide:moved': { guideId: string; pageId: string; position: number }
  'guide:removed': { guideId: string; pageId: string }
  'history:changed': { canRedo: boolean; canUndo: boolean }
  /* 历史 */
  'history:pushed': { canRedo: boolean; canUndo: boolean }

  'hover:changed': { id: null | string }
  'page:activated': { pageId: string }
  /* 页面 */
  'page:added': { pageId: string }
  'page:copied': { newPageId: string; sourcePageId: string }
  'page:removed': { pageId: string }
  'page:updated': {
    pageId: string
    patch: Partial<
      Pick<
        PageNode,
        'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
      >
    >
  }
  'plugin:disposed': { name: string }
  'plugin:registered': { name: string }
  'plugin:state-changed': { name: string; status: string }
  'repeat-group:created': { group: RepeatGroup }

  'repeat-group:removed': { deleteElements: boolean; id: string }
  'repeat-group:updated': {
    id: string
    patch: Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
  }
  /* 选择 / 悬停 / 内联编辑 */
  'selection:changed': { ids: string[]; nodes: ElementNode[] }
  'settings:changed': { settings: DesignerSettings }
  'state:changed': EmptyEvent
  /* 页面模板（主页） */
  'template:added': { template: PageTemplate }
  'template:applied': { pageIds: string[]; templateId: string }
  'template:edit-changed': { templateId: null | string }
  'template:removed': { id: string }
  'template:updated': {
    id: string
    patch: Partial<
      Pick<
        PageTemplate,
        | 'background'
        | 'baseTemplateId'
        | 'evenPages'
        | 'facingPages'
        | 'name'
        | 'oddPages'
      >
    >
  }
  'toast:shown': { kind: DesignerToastKind; text: string }
  /* 工具与视图 */
  'tool:changed': { tool: string }
  'zoom:changed': { zoom: number }
} & {
  /** 泛化兜底：任意 store action 自动触发，如 on('action:history.undo', …) */
  [key: `action:${string}`]: StoreActionEvent
}

/* ---------------- 类型化事件总线 ---------------- */

type EventType = string | symbol
type WildcardHandler<Events> = (
  type: keyof Events,
  event: Events[keyof Events],
) => void

/**
 * mitt 的强类型包装：
 * - on/once 返回解绑函数（方便插件式生命周期管理）；
 * - 支持 `'*'` 通配监听所有事件；
 * - emit 时通配监听器同步收到 (type, payload)。
 */
export class TypedEventBus<Events extends object> {
  private emitter = mitt<Record<EventType, unknown>>()
  private wildcard = new Set<WildcardHandler<Events>>()

  emit<K extends keyof Events>(type: K, event: Events[K]): void {
    this.emitter.emit(type as EventType, event)
    for (const handler of this.wildcard) {
      handler(type, event as Events[keyof Events])
    }
  }
  off<K extends keyof Events>(
    type: K,
    handler: (event: Events[K]) => void,
  ): void {
    this.emitter.off(type as EventType, handler as (event: unknown) => void)
  }
  /** 清空全部监听（含通配），用于整体销毁 */
  offAll(): void {
    this.emitter.all.clear()
    this.wildcard.clear()
  }

  /** 监听事件，返回解绑函数 */
  on<K extends keyof Events>(
    type: K,
    handler: (event: Events[K]) => void,
  ): () => void
  /** 通配监听所有事件 */
  on(type: '*', handler: WildcardHandler<Events>): () => void
  // 实现签名从宽（内部转为 mitt 的 EventType），公开重载保证类型安全
  on(
    type: '*' | EventType,
    handler: ((event: never) => void) | WildcardHandler<Events>,
  ): () => void {
    if (type === '*') {
      const handler_ = handler as WildcardHandler<Events>
      this.wildcard.add(handler_)
      return () => this.wildcard.delete(handler_)
    }
    this.emitter.on(type as EventType, handler as (event: unknown) => void)
    return () =>
      this.emitter.off(type as EventType, handler as (event: unknown) => void)
  }

  /** 监听一次后自动解绑，返回解绑函数 */
  once<K extends keyof Events>(
    type: K,
    handler: (event: Events[K]) => void,
  ): () => void {
    const off = this.on(type, (event) => {
      off()
      handler(event)
    })
    return off
  }
}

/* ---------------- 全局单例 ---------------- */

let singleton: null | TypedEventBus<DesignerEventMap> = null

/** 全局事件总线单例（由 editor context 创建并共享，pointer-drag 等核心模块亦可直接发射） */
export function getEventBus(): TypedEventBus<DesignerEventMap> {
  if (!singleton) {
    singleton = new TypedEventBus<DesignerEventMap>()
  }
  return singleton
}

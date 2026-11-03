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
import type { DataSource, ElementNode, Guide, PageNode, RepeatGroup } from './types'

/* ---------------- 事件 payload 结构类型 ---------------- */

/** 与 store.settings 结构一致（结构化兼容，避免 core 反向依赖 designer） */
export interface DesignerSettings {
  showRulers: boolean
  showGrid: boolean
  showGuides: boolean
  snapToGrid: boolean
  snapToGuides: boolean
  snapToElements: boolean
  /** 锁定全部参考线：禁止拖动 / 拖出新建 */
  guidesLocked: boolean
  gridSize: number
  previewWithData: boolean
  /** 多页面排列方式：纵向堆叠 / 横向一排 / 网格 */
  pageLayoutMode: 'vertical' | 'horizontal' | 'grid'
}

export type DesignerDialogName = 'preview' | 'page' | 'datasource' | 'repeat' | 'element' | 'guide' | null

export interface DesignerDialogState {
  name: DesignerDialogName
  pageId?: string
  /** repeat 对话框：要编辑的循环区块 id（缺省 = 新建模式） */
  groupId?: string
  /** guide 对话框：要编辑的参考线 id（缺省 = 新建模式） */
  guideId?: string
}

export type DesignerToastKind = 'info' | 'success' | 'error'

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'

/** `action:<name>` 泛化事件的 payload：任意 store action 的调用记录 */
export interface StoreActionEvent {
  /** action 名称，如 'addElement' */
  name: string
  args: unknown[]
  result: unknown
}

/** 无 payload 事件的空对象类型 */
export type EmptyEvent = Record<string, never>

/* ---------------- 事件目录 ---------------- */

/**
 * 设计器全局事件目录。命名约定：`<域>:<动作>`。
 * store 未显式映射的 action 会自动发 `action:<函数名>`（见 StoreActionEvent）。
 */
export type DesignerEventMap = {
  /* 文档 */
  /** 任意文档数据变更（页面 / 元素 / 数据源 / 循环区块，含拖拽中间态） */
  'document:changed': EmptyEvent
  'document:new': EmptyEvent
  'document:loaded': { skippedTypes?: string[] }
  'document:renamed': { name: string }

  /* 选择 / 悬停 / 内联编辑 */
  'selection:changed': { ids: string[], nodes: ElementNode[] }
  'hover:changed': { id: string | null }
  'editing:changed': { id: string | null }

  /* 元素 */
  'element:added': { node: ElementNode, pageId: string }
  /** transient = 拖拽 / 输入等连续中间态（未入历史） */
  'element:updated': { node: ElementNode | null, patch: Record<string, unknown>, transient: boolean }
  'element:removed': { ids: string[], nodes: ElementNode[] }
  'element:duplicated': { sourceIds: string[], sourceNodes: ElementNode[] }
  'element:renamed': { id: string, name: string }
  'element:flags-changed': { id: string, visible: boolean, locked: boolean }
  'element:reordered': { pageId?: string, nodeId?: string }
  'element:aligned': { mode: AlignMode }
  'element:distributed': { axis: 'h' | 'v' }
  'element:nudged': { deltaX: number, deltaY: number }

  /* 页面 */
  'page:added': { pageId: string }
  'page:copied': { sourcePageId: string, newPageId: string }
  'page:removed': { pageId: string }
  'page:updated': { pageId: string, patch: Partial<Pick<PageNode, 'name' | 'width' | 'height' | 'background'>> }
  'page:activated': { pageId: string }

  /* 参考线 */
  'guide:added': { pageId: string, guide: Guide }
  'guide:moved': { pageId: string, guideId: string, position: number }
  'guide:removed': { pageId: string, guideId: string }
  'guide:cleared': { pageId?: string }

  /* 历史 */
  'history:pushed': { canUndo: boolean, canRedo: boolean }
  'history:changed': { canUndo: boolean, canRedo: boolean }

  /* 剪贴板 */
  'clipboard:copied': { nodes: ElementNode[] }
  'clipboard:cut': { nodes: ElementNode[] }
  'clipboard:pasted': { nodes: ElementNode[] }

  /* 工具与视图 */
  'tool:changed': { tool: string }
  'zoom:changed': { zoom: number }
  'settings:changed': { settings: DesignerSettings }
  /** tag 标识交互种类：move / resize / rotate / marquee / create / guide */
  'drag:start': { tag: string }
  'drag:end': { tag: string, moved: boolean }

  /* 数据 */
  'datasource:upserted': { source: DataSource }
  'datasource:removed': { key: string }
  'repeat-group:created': { group: RepeatGroup }
  'repeat-group:updated': { id: string, patch: Partial<Omit<RepeatGroup, 'id' | 'pageId'>> }
  'repeat-group:removed': { id: string, deleteElements: boolean }

  /* UI */
  'dialog:opened': { dialog: DesignerDialogState }
  'dialog:closed': EmptyEvent
  'context-menu:opened': { x: number, y: number }
  'context-menu:closed': EmptyEvent
  'toast:shown': { text: string, kind: DesignerToastKind }

  /* 命令 / 插件（系统层） */
  'command:before': { id: string, args: unknown[] }
  'command:after': { id: string, args: unknown[] }
  'command:error': { id: string, error: unknown }
  'command:unknown': { id: string }
  /** 命令注册表内容变化（注册 / 注销 / 替换），菜单与快捷键索引据此重建 */
  'commands:changed': EmptyEvent
  'plugin:registered': { name: string }
  'plugin:disposed': { name: string }
} & {
  /** 泛化兜底：任意 store action 自动触发，如 on('action:undo', …) */
  [key: `action:${string}`]: StoreActionEvent
}

/* ---------------- 类型化事件总线 ---------------- */

type EventType = string | symbol
type WildcardHandler<Events> = (type: keyof Events, event: Events[keyof Events]) => void

/**
 * mitt 的强类型包装：
 * - on/once 返回解绑函数（方便插件式生命周期管理）；
 * - 支持 `'*'` 通配监听所有事件；
 * - emit 时通配监听器同步收到 (type, payload)。
 */
export class TypedEventBus<Events extends object> {
  private emitter = mitt<Record<EventType, unknown>>()
  private wildcard = new Set<WildcardHandler<Events>>()

  /** 监听事件，返回解绑函数 */
  on<K extends keyof Events>(type: K, handler: (event: Events[K]) => void): () => void
  /** 通配监听所有事件 */
  on(type: '*', handler: WildcardHandler<Events>): () => void
  // 实现签名从宽（内部转为 mitt 的 EventType），公开重载保证类型安全
  on(type: EventType | '*', handler: ((event: never) => void) | WildcardHandler<Events>): () => void {
    if (type === '*') {
      const handler_ = handler as WildcardHandler<Events>
      this.wildcard.add(handler_)
      return () => this.wildcard.delete(handler_)
    }
    this.emitter.on(type as EventType, handler as (event: unknown) => void)
    return () => this.emitter.off(type as EventType, handler as (event: unknown) => void)
  }

  /** 监听一次后自动解绑，返回解绑函数 */
  once<K extends keyof Events>(type: K, handler: (event: Events[K]) => void): () => void {
    const off = this.on(type, (event) => {
      off()
      handler(event)
    })
    return off
  }

  off<K extends keyof Events>(type: K, handler: (event: Events[K]) => void): void {
    this.emitter.off(type as EventType, handler as (event: unknown) => void)
  }

  /** 清空全部监听（含通配），用于整体销毁 */
  offAll(): void {
    this.emitter.all.clear()
    this.wildcard.clear()
  }

  emit<K extends keyof Events>(type: K, event: Events[K]): void {
    this.emitter.emit(type as EventType, event)
    for (const handler of this.wildcard) {
      handler(type, event as Events[keyof Events])
    }
  }
}

/* ---------------- 全局单例 ---------------- */

let singleton: TypedEventBus<DesignerEventMap> | null = null

/** 全局事件总线单例（由 editor context 创建并共享，pointer-drag 等核心模块亦可直接发射） */
export function getEventBus(): TypedEventBus<DesignerEventMap> {
  if (!singleton) {
    singleton = new TypedEventBus<DesignerEventMap>()
  }
  return singleton
}

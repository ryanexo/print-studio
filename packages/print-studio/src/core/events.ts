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

/** 设计器视图设置快照，结构与设计器 store 的 `view.settings` 保持一致。 */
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

/** 设计器内置对话框名称；`null` 表示当前没有对话框打开。 */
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

/** 对话框状态，`dialog:opened` 事件的 payload。 */
export interface DesignerDialogState {
  /** repeat 对话框：要编辑的循环区块 id（缺省 = 新建模式） */
  groupId?: string
  /** guide 对话框：要编辑的参考线 id（缺省 = 新建模式） */
  guideId?: string
  /** 要打开的对话框名称。 */
  name: DesignerDialogName
  /** 对话框作用的页面 id（可选）。 */
  pageId?: string
}

/** 提示（toast）的种类。 */
export type DesignerToastKind = 'error' | 'info' | 'success'

export type { AlignMode } from './align'

/** `action:<name>` 泛化事件的 payload：store action 的调用记录。 */
export interface StoreActionEvent {
  /** action 的实参列表。 */
  args: unknown[]
  /** 带领域的 action 名称，如 `'element.add'`。 */
  name: string
  /** action 的返回值。 */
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
  /** store action 执行抛错：`name` / `args` 标识调用，`error` 为原始错误 */
  'action:failed': {
    args: unknown[]
    error: unknown
    name: string
    result: undefined
  }
  /** 画布（页面外虚无区域）背景色变化：preset 为预设 id（'custom' 表示自定义），color 为最终 CSS 颜色值 */
  'canvas:background-changed': { color: string; preset: string }
  /* 剪贴板 */
  /** 元素复制到剪贴板 */
  'clipboard:copied': { nodes: ElementNode[] }
  /** 元素剪切到剪贴板（并从文档移除） */
  'clipboard:cut': { nodes: ElementNode[] }
  /** 剪贴板元素粘贴进文档 */
  'clipboard:pasted': { nodes: ElementNode[] }
  /** 命令执行后触发（`id` 命令 id，`args` 实参） */
  'command:after': { args: unknown[]; id: string }
  /* 命令 / 插件（系统层） */
  /** 命令执行前触发 */
  'command:before': { args: unknown[]; id: string }
  /** 命令执行抛错 */
  'command:error': { error: unknown; id: string }

  /** 调用了未注册的命令 */
  'command:unknown': { id: string }
  /** 命令注册表内容变化（注册 / 注销 / 替换），菜单与快捷键索引据此重建 */
  'commands:changed': EmptyEvent
  /** 右键菜单关闭 */
  'context-menu:closed': EmptyEvent

  /** 右键菜单打开，`x` / `y` 为打开位置 */
  'context-menu:opened': { x: number; y: number }
  /** 数据源移除，`key` 为其键名 */
  'datasource:removed': { key: string }
  /* 数据 */
  /** 数据源新增或更新（upsert） */
  'datasource:upserted': { source: DataSource }
  /** 对话框关闭 */
  'dialog:closed': EmptyEvent
  /* UI */
  /** 对话框打开 */
  'dialog:opened': { dialog: DesignerDialogState }
  /* 文档 */
  /** 任意文档数据变更（页面 / 元素 / 数据源 / 循环区块，含拖拽中间态） */
  'document:changed': EmptyEvent
  /** 文档加载完成；`skippedTypes` 为因未注册而跳过的元素类型 */
  'document:loaded': { skippedTypes?: string[] }
  /** 新建文档（内容重置） */
  'document:new': EmptyEvent
  /** 文档重命名，`name` 为新名称 */
  'document:renamed': { name: string }
  /** 拖拽会话结束；`moved` 表示指针是否越过阈值真正发生了拖动 */
  'drag:end': { moved: boolean; tag: string }
  /** 拖拽会话开始（越过阈值时触发一次）；`tag` 标识交互种类：move / resize / rotate / marquee / create / guide */
  'drag:start': { tag: string }

  /** 内联编辑目标变化；`id` 为元素 id，`null` 表示退出编辑 */
  'editing:changed': { id: null | string }
  /** 元素组创建 */
  'element-group:created': { group: ElementGroup }
  /** 元素组移除；`deleteElements` 表示是否连同成员元素一并删除（仅解组时为 `false`） */
  'element-group:removed': { deleteElements: boolean; id: string }
  /** 元素组更新 */
  'element-group:updated': {
    id: string
    patch: Partial<Omit<ElementGroup, 'id' | 'pageId'>>
  }
  /* 元素 */
  /** 元素添加到页面 */
  'element:added': { node: ElementNode; pageId: string }

  /** 执行对齐，`mode` 为对齐模式 */
  'element:aligned': { mode: AlignMode }
  /** 执行分布对象，`mode` 为分布模式 */
  'element:distributed': { mode: AlignMode }
  /** 元素被复制出副本；`sourceIds` / `sourceNodes` 为源元素 */
  'element:duplicated': { sourceIds: string[]; sourceNodes: ElementNode[] }
  /** 元素的可见 / 锁定标记变化 */
  'element:flags-changed': { id: string; locked: boolean; visible: boolean }
  /** 键盘微移元素，`deltaX` / `deltaY` 为位移量（mm） */
  'element:nudged': { deltaX: number; deltaY: number }

  /** 元素被移除 */
  'element:removed': { ids: string[]; nodes: ElementNode[] }
  /** 元素重命名，`name` 为新名称 */
  'element:renamed': { id: string; name: string }

  /** 元素叠放次序变化 */
  'element:reordered': { nodeId?: string; pageId?: string }
  /** 执行分布间距，`direction` 为间距方向 */
  'element:spacingDistributed': { direction: SpacingDirection }
  /** 元素属性更新；`transient` 表示拖拽 / 输入等连续中间态（未入历史） */
  'element:updated': {
    node: ElementNode | null
    patch: Record<string, unknown>
    transient: boolean
  }

  /** 元素集合发生任意增删改 */
  'elements:changed': EmptyEvent
  /** 跟随块创建 */
  'follow-block:created': { block: FollowBlock }
  /** 跟随块移除 */
  'follow-block:removed': { id: string }
  /** 跟随块更新 */
  'follow-block:updated': { id: string; patch: Partial<FollowBlock> }
  /* 参考线 */
  /** 参考线添加到页面 */
  'guide:added': { guide: Guide; pageId: string }

  /** 清空参考线；`pageId` 缺省表示清空所有页面 */
  'guide:cleared': { pageId?: string }
  /** 参考线移动，`position` 为新位置 */
  'guide:moved': { guideId: string; pageId: string; position: number }
  /** 参考线移除 */
  'guide:removed': { guideId: string; pageId: string }
  /** 历史（撤销 / 重做）可用性变化 */
  'history:changed': { canRedo: boolean; canUndo: boolean }
  /* 历史 */
  /** 新的历史记录入栈 */
  'history:pushed': { canRedo: boolean; canUndo: boolean }

  /** 悬停元素变化；`null` 表示无悬停 */
  'hover:changed': { id: null | string }
  /** 当前激活页面切换 */
  'page:activated': { pageId: string }
  /* 页面 */
  /** 页面新增 */
  'page:added': { pageId: string }
  /** 页面复制；`sourcePageId` 为源页面，`newPageId` 为副本 */
  'page:copied': { newPageId: string; sourcePageId: string }
  /** 页面移除 */
  'page:removed': { pageId: string }
  /** 页面属性（尺寸 / 边距 / 背景等）更新 */
  'page:updated': {
    pageId: string
    patch: Partial<
      Pick<
        PageNode,
        'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
      >
    >
  }
  /** 插件销毁 */
  'plugin:disposed': { name: string }
  /** 插件注册 */
  'plugin:registered': { name: string }
  /** 插件生命周期状态变化，`status` 为新状态 */
  'plugin:state-changed': { name: string; status: string }
  /** 循环区块创建 */
  'repeat-group:created': { group: RepeatGroup }

  /** 循环区块移除；`deleteElements` 表示是否连同成员元素一并删除 */
  'repeat-group:removed': { deleteElements: boolean; id: string }
  /** 循环区块更新 */
  'repeat-group:updated': {
    id: string
    patch: Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
  }
  /* 选择 / 悬停 / 内联编辑 */
  /** 选中集变化 */
  'selection:changed': { ids: string[]; nodes: ElementNode[] }
  /** 视图设置变化 */
  'settings:changed': { settings: DesignerSettings }
  /** 核心状态（选中集、激活页面、历史可用性、文档脏标记）变化的粗粒度信号 */
  'state:changed': EmptyEvent
  /* 页面模板（主页） */
  /** 页面模板新增 */
  'template:added': { template: PageTemplate }
  /** 页面模板被应用到页面，`pageIds` 为受影响的页面 */
  'template:applied': { pageIds: string[]; templateId: string }
  /** 模板编辑状态变化；`templateId` 为进入编辑的模板，`null` 表示退出编辑 */
  'template:edit-changed': { templateId: null | string }
  /** 页面模板移除 */
  'template:removed': { id: string }
  /** 页面模板更新 */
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
  /** 提示（toast）展示 */
  'toast:shown': { kind: DesignerToastKind; text: string }
  /* 工具与视图 */
  /** 当前工具切换 */
  'tool:changed': { tool: string }
  /** 画布缩放变化，`zoom` 为缩放比例 */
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
 * 基于 mitt 的强类型事件总线：
 * - `on` / `once` 返回解绑函数，便于在插件生命周期中清理；
 * - 支持 `'*'` 通配监听所有事件；
 * - `emit` 时通配监听器同步收到 `(type, payload)`。
 *
 * @example
 * ```ts
 * const off = events.on('element:added', ({ node, pageId }) => { ... })
 * events.on('*', (type, event) => console.log(type, event))
 * off()
 * ```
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

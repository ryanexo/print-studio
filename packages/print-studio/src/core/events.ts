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
  /** 是否开启单击画布直接按默认尺寸创建元素；关闭时需拖拽创建。 */
  clickToCreate: boolean
  /** 网格间距（mm）。 */
  gridSize: number
  /** 是否锁定全部参考线；锁定时禁止拖动参考线或从标尺拖出新参考线。 */
  guidesLocked: boolean
  /** 多页面排列方式：纵向堆叠（`'vertical'`）、横向一排（`'horizontal'`）或网格（`'grid'`）。 */
  pageLayoutMode: 'grid' | 'horizontal' | 'vertical'
  /** 是否在编辑画布中启用数据预览（使用数据源示例数据解析绑定）。 */
  previewWithData: boolean
  /** 是否在页面背景显示对齐网格。 */
  showGrid: boolean
  /** 是否显示页面参考线。 */
  showGuides: boolean
  /** 是否显示页边距虚线框。 */
  showMargins: boolean
  /** 是否显示画布顶部与左侧标尺。 */
  showRulers: boolean
  /** 拖动或调整尺寸时是否吸附到同页其他元素的边缘与中心线。 */
  snapToElements: boolean
  /** 拖动或调整尺寸时是否吸附到网格线。 */
  snapToGrid: boolean
  /** 拖动或调整尺寸时是否吸附到页面参考线。 */
  snapToGuides: boolean
  /** 拖动或调整尺寸时是否吸附到页边距线。 */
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
  /** store action 执行抛错时触发。 */
  'action:failed': {
    /** 调用该 action 时传入的参数列表。 */
    args: unknown[]
    /** action 抛出的原始错误对象。 */
    error: unknown
    /** 带领域的 action 名称，如 `'element.add'`。 */
    name: string
    /** 失败时的固定返回值（恒为 `undefined`）。 */
    result: undefined
  }
  /** 画布（页面外区域）背景色变化时触发。 */
  'canvas:background-changed': {
    /** 最终生效的 CSS 背景颜色值。 */
    color: string
    /** 背景色预设标识；自定义颜色时为 `'custom'`。 */
    preset: string
  }
  /* 剪贴板 */
  /** 选中元素复制到剪贴板时触发。 */
  'clipboard:copied': {
    /** 被复制的元素节点列表。 */
    nodes: ElementNode[]
  }
  /** 选中元素剪切到剪贴板并从文档移除时触发。 */
  'clipboard:cut': {
    /** 被剪切的元素节点列表。 */
    nodes: ElementNode[]
  }
  /** 剪贴板中的元素粘贴进文档时触发。 */
  'clipboard:pasted': {
    /** 新粘贴生成的元素节点列表。 */
    nodes: ElementNode[]
  }
  /** 命令执行完成后触发。 */
  'command:after': {
    /** 调用命令时传入的参数列表。 */
    args: unknown[]
    /** 已执行的命令 ID。 */
    id: string
  }
  /* 命令 / 插件（系统层） */
  /** 命令即将执行前触发。 */
  'command:before': {
    /** 调用命令时传入的参数列表。 */
    args: unknown[]
    /** 即将执行的命令 ID。 */
    id: string
  }
  /** 命令执行抛错时触发。 */
  'command:error': {
    /** 命令抛出的错误对象。 */
    error: unknown
    /** 出错的命令 ID。 */
    id: string
  }

  /** 尝试执行未注册的命令时触发。 */
  'command:unknown': {
    /** 未找到的命令 ID。 */
    id: string
  }
  /** 命令注册表内容变化（注册、注销或替换），菜单与快捷键索引据此重建。 */
  'commands:changed': EmptyEvent
  /** 右键菜单关闭时触发。 */
  'context-menu:closed': EmptyEvent

  /** 右键菜单打开时触发。 */
  'context-menu:opened': {
    /** 菜单打开位置的视口水平坐标（px）。 */
    x: number
    /** 菜单打开位置的视口垂直坐标（px）。 */
    y: number
  }
  /** 数据源被移除时触发。 */
  'datasource:removed': {
    /** 被移除数据源的根键名。 */
    key: string
  }
  /* 数据 */
  /** 数据源新增或更新时触发。 */
  'datasource:upserted': {
    /** 新增或更新后的数据源对象。 */
    source: DataSource
  }
  /** 对话框关闭时触发。 */
  'dialog:closed': EmptyEvent
  /* UI */
  /** 对话框打开时触发。 */
  'dialog:opened': {
    /** 当前打开的对话框状态。 */
    dialog: DesignerDialogState
  }
  /* 文档 */
  /** 任意文档数据变更（页面、元素、数据源、循环区块等，含拖拽中间态）。 */
  'document:changed': EmptyEvent
  /** 文档加载完成时触发。 */
  'document:loaded': {
    /** 因未注册元素定义而被跳过的元素类型列表。 */
    skippedTypes?: string[]
  }
  /** 新建文档（内容重置）时触发。 */
  'document:new': EmptyEvent
  /** 文档重命名时触发。 */
  'document:renamed': {
    /** 修改后的文档名称。 */
    name: string
  }
  /** 拖拽会话结束时触发。 */
  'drag:end': {
    /** 指针是否越过阈值实际发生了拖拽位移。 */
    moved: boolean
    /** 拖拽交互类型标识，如 `'move'`、`'resize'`、`'rotate'`、`'marquee'`、`'create'`、`'guide'`。 */
    tag: string
  }
  /** 拖拽会话开始（越过阈值时触发一次）。 */
  'drag:start': {
    /** 拖拽交互类型标识，如 `'move'`、`'resize'`、`'rotate'`、`'marquee'`、`'create'`、`'guide'`。 */
    tag: string
  }

  /** 画布内联编辑目标变化时触发。 */
  'editing:changed': {
    /** 当前处于内联编辑状态的元素 ID；退出编辑时为 `null`。 */
    id: null | string
  }
  /** 图层组创建时触发。 */
  'element-group:created': {
    /** 新创建的图层组对象。 */
    group: ElementGroup
  }
  /** 图层组移除时触发。 */
  'element-group:removed': {
    /** 是否连同成员元素一并删除；仅解组时为 `false`。 */
    deleteElements: boolean
    /** 被移除的图层组 ID。 */
    id: string
  }
  /** 图层组属性更新时触发。 */
  'element-group:updated': {
    /** 被更新的图层组 ID。 */
    id: string
    /** 应用到图层组的属性补丁。 */
    patch: Partial<Omit<ElementGroup, 'id' | 'pageId'>>
  }
  /* 元素 */
  /** 元素添加到页面时触发。 */
  'element:added': {
    /** 新添加的元素节点。 */
    node: ElementNode
    /** 目标页面 ID。 */
    pageId: string
  }

  /** 执行元素对齐操作时触发。 */
  'element:aligned': {
    /** 所执行的对齐方式。 */
    mode: AlignMode
  }
  /** 执行元素分布对象操作时触发。 */
  'element:distributed': {
    /** 所执行的分布对齐方式。 */
    mode: AlignMode
  }
  /** 元素创建副本时触发。 */
  'element:duplicated': {
    /** 源元素 ID 列表。 */
    sourceIds: string[]
    /** 源元素节点列表。 */
    sourceNodes: ElementNode[]
  }
  /** 元素的可见或锁定状态变化时触发。 */
  'element:flags-changed': {
    /** 目标元素 ID。 */
    id: string
    /** 变化后的锁定状态。 */
    locked: boolean
    /** 变化后的可见状态。 */
    visible: boolean
  }
  /** 键盘微调选中元素位置时触发。 */
  'element:nudged': {
    /** 水平位移量（mm）。 */
    deltaX: number
    /** 垂直位移量（mm）。 */
    deltaY: number
  }

  /** 元素被移除时触发。 */
  'element:removed': {
    /** 被移除的元素 ID 列表。 */
    ids: string[]
    /** 被移除的元素节点列表。 */
    nodes: ElementNode[]
  }
  /** 元素重命名时触发。 */
  'element:renamed': {
    /** 目标元素 ID。 */
    id: string
    /** 修改后的图层名称。 */
    name: string
  }

  /** 元素叠放次序变化时触发。 */
  'element:reordered': {
    /** 调整顺序的目标元素 ID（整体重排时可能省略）。 */
    nodeId?: string
    /** 发生次序变化的页面 ID。 */
    pageId?: string
  }
  /** 执行元素均匀分布间距操作时触发。 */
  'element:spacingDistributed': {
    /** 分布间距的方向（水平或垂直）。 */
    direction: SpacingDirection
  }
  /** 元素属性更新时触发。 */
  'element:updated': {
    /** 更新后的元素节点；批量或目标不存在时可能为 `null`。 */
    node: ElementNode | null
    /** 本次应用的属性补丁。 */
    patch: Record<string, unknown>
    /** 是否为拖拽或连续输入中的临时更新（未入历史栈）。 */
    transient: boolean
  }

  /** 元素集合发生任意增删改时触发。 */
  'elements:changed': EmptyEvent
  /** 跟随块创建时触发。 */
  'follow-block:created': {
    /** 新创建的跟随块对象。 */
    block: FollowBlock
  }
  /** 跟随块移除时触发。 */
  'follow-block:removed': {
    /** 被移除的跟随块 ID。 */
    id: string
  }
  /** 跟随块更新时触发。 */
  'follow-block:updated': {
    /** 被更新的跟随块 ID。 */
    id: string
    /** 应用到跟随块的属性补丁。 */
    patch: Partial<FollowBlock>
  }
  /* 参考线 */
  /** 参考线添加到页面时触发。 */
  'guide:added': {
    /** 新添加的参考线对象。 */
    guide: Guide
    /** 所属页面 ID。 */
    pageId: string
  }

  /** 清空参考线时触发。 */
  'guide:cleared': {
    /** 清空参考线的页面 ID；省略表示清空所有页面。 */
    pageId?: string
  }
  /** 参考线位置移动时触发。 */
  'guide:moved': {
    /** 移动的参考线 ID。 */
    guideId: string
    /** 所属页面 ID。 */
    pageId: string
    /** 参考线的新坐标位置（mm）。 */
    position: number
  }
  /** 参考线移除时触发。 */
  'guide:removed': {
    /** 被移除的参考线 ID。 */
    guideId: string
    /** 所属页面 ID。 */
    pageId: string
  }
  /** 历史记录（撤销 / 重做）可用性变化时触发。 */
  'history:changed': {
    /** 当前是否可以重做。 */
    canRedo: boolean
    /** 当前是否可以撤销。 */
    canUndo: boolean
  }
  /* 历史 */
  /** 新的历史快照入栈时触发。 */
  'history:pushed': {
    /** 入栈后是否可以重做。 */
    canRedo: boolean
    /** 入栈后是否可以撤销。 */
    canUndo: boolean
  }

  /** 画布悬停元素变化时触发。 */
  'hover:changed': {
    /** 当前悬停的元素 ID；移出所有元素时为 `null`。 */
    id: null | string
  }
  /** 当前活动页面切换时触发。 */
  'page:activated': {
    /** 切换后的活动页面 ID。 */
    pageId: string
  }
  /* 页面 */
  /** 页面新增时触发。 */
  'page:added': {
    /** 新页面的 ID。 */
    pageId: string
  }
  /** 页面复制完成时触发。 */
  'page:copied': {
    /** 新生成的副本页面 ID。 */
    newPageId: string
    /** 源页面 ID。 */
    sourcePageId: string
  }
  /** 页面移除时触发。 */
  'page:removed': {
    /** 被移除的页面 ID。 */
    pageId: string
  }
  /** 页面属性（尺寸、页边距、背景、名称、模板）更新时触发。 */
  'page:updated': {
    /** 被更新的页面 ID。 */
    pageId: string
    /** 应用到页面的属性补丁。 */
    patch: Partial<
      Pick<
        PageNode,
        'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
      >
    >
  }
  /** 插件销毁时触发。 */
  'plugin:disposed': {
    /** 被销毁的插件名称或标识。 */
    name: string
  }
  /** 插件注册完成时触发。 */
  'plugin:registered': {
    /** 已注册的插件名称或标识。 */
    name: string
  }
  /** 插件生命周期状态变化时触发。 */
  'plugin:state-changed': {
    /** 插件名称或标识。 */
    name: string
    /** 变更后的插件状态值。 */
    status: string
  }
  /** 循环区块创建时触发。 */
  'repeat-group:created': {
    /** 新创建的循环区块对象。 */
    group: RepeatGroup
  }

  /** 循环区块移除时触发。 */
  'repeat-group:removed': {
    /** 是否连同成员元素一并删除。 */
    deleteElements: boolean
    /** 被移除的循环区块 ID。 */
    id: string
  }
  /** 循环区块更新时触发。 */
  'repeat-group:updated': {
    /** 被更新的循环区块 ID。 */
    id: string
    /** 应用到循环区块的属性补丁。 */
    patch: Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
  }
  /* 选择 / 悬停 / 内联编辑 */
  /** 选区变化时触发。 */
  'selection:changed': {
    /** 当前选中元素的 ID 列表。 */
    ids: string[]
    /** 当前选中元素的节点列表。 */
    nodes: ElementNode[]
    /** 独立选择对象的键：元素 ID 或带种类前缀的组键。 */
    targetIds: string[]
  }
  /** 设计器视图设置变化时触发。 */
  'settings:changed': {
    /** 变更后的完整视图设置快照。 */
    settings: DesignerSettings
  }
  /** 核心状态（选区、活动页面、历史可用性、文档脏标记）变化的粗粒度通知。 */
  'state:changed': EmptyEvent
  /* 页面模板（主页） */
  /** 页面模板新增时触发。 */
  'template:added': {
    /** 新增的页面模板对象。 */
    template: PageTemplate
  }
  /** 页面模板应用到指定页面时触发。 */
  'template:applied': {
    /** 受影响的页面 ID 列表。 */
    pageIds: string[]
    /** 被应用的页面模板 ID。 */
    templateId: string
  }
  /** 页面模板编辑状态变化时触发。 */
  'template:edit-changed': {
    /** 当前进入编辑的页面模板 ID；退出模板编辑时为 `null`。 */
    templateId: null | string
  }
  /** 页面模板移除时触发。 */
  'template:removed': {
    /** 被移除的页面模板 ID。 */
    id: string
  }
  /** 页面模板属性更新时触发。 */
  'template:updated': {
    /** 被更新的页面模板 ID。 */
    id: string
    /** 应用到页面模板的属性补丁。 */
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
  /** 提示（toast）展示时触发。 */
  'toast:shown': {
    /** 提示类型（信息、成功或错误）。 */
    kind: DesignerToastKind
    /** 展示的提示文本内容。 */
    text: string
  }
  /* 工具与视图 */
  /** 当前激活工具切换时触发。 */
  'tool:changed': {
    /** 切换后的工具标识（如 `'select'`、`'hand'` 或元素类型标识）。 */
    tool: string
  }
  /** 画布缩放比例变化时触发。 */
  'zoom:changed': {
    /** 变化后的缩放比例（`1` 表示 100%）。 */
    zoom: number
  }
} & {
  /** 泛化兜底：任意 store action 自动触发，如 `on('action:history.undo', …)`。 */
  [key: `action:${string}`]: StoreActionEvent
}

/* ---------------- 类型化事件总线 ---------------- */

/** 事件总线支持的事件键类型。 */
type EventType = string | symbol
/** 通配事件监听器，接收触发的事件名与对应载荷。 */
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

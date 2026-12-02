import type { EditorContext } from '../context/editor-context'
import type { createDataSourceStore } from '../stores/data-source-store'
import type { createDocumentStore } from '../stores/document-store'
import type { createElementStore } from '../stores/element-store'
import type { createFollowBlockStore } from '../stores/follow-block-store'
import type { createPageStore } from '../stores/page-store'
import type { createTemplateStore } from '../stores/template-store'
import type { createViewStore } from '../stores/view-store'

/** 教程场景初始化阶段可访问的受限编辑器状态操作接口。 */
export interface TutorialEditor {
  /** 数据源操作集合（仅开放新增/覆盖）。 */
  dataSource: Pick<ReturnType<typeof createDataSourceStore>, 'upsert'>
  /** 文档数据读取与重命名操作。 */
  document: Pick<ReturnType<typeof createDocumentStore>, 'data' | 'rename'>
  /** 元素新增与属性更新操作。 */
  element: Pick<ReturnType<typeof createElementStore>, 'add' | 'updateProps'>
  /** 跟随块创建操作。 */
  followBlock: Pick<ReturnType<typeof createFollowBlockStore>, 'create'>
  /** 页面新增、激活切换与属性更新操作。 */
  page: Pick<ReturnType<typeof createPageStore>, 'add' | 'setActive' | 'update'>
  /** 页面模板创建、编辑态切换、更新与应用操作。 */
  template: Pick<
    ReturnType<typeof createTemplateStore>,
    | 'applyToPages'
    | 'create'
    | 'enterEdit'
    | 'exitEdit'
    | 'update'
    | 'updatePage'
  >
  /** 设计器视图设置更新操作。 */
  view: Pick<ReturnType<typeof createViewStore>, 'updateSettings'>
}

/** 内置交互教程课程的基础元数据定义。 */
export interface TutorialDefinition {
  /** 教程示例页面高度（mm）。 */
  height: number
  /** 教程课程唯一标识。 */
  id: string
  /** 教程示例数据的明细条数。 */
  itemCount: number
  /** 教程示例页面宽度（mm）。 */
  width: number
}

/** 教程大纲步骤描述。 */
export interface TutorialStep {
  /** 跳转到该步骤时可选执行的场景状态准备函数。 */
  apply?: (editor: TutorialEditor, course: TutorialDefinition) => void
  /** 步骤唯一标识。 */
  id: string
  /** 步骤引导聚焦的主要区域（`'canvas'` 画布或 `'menu'` 菜单）。 */
  target: 'canvas' | 'menu'
}

/** 教程操作目标定位配置，可通过已注册引导 ID 或 CSS 选择器定位 DOM 元素。 */
export interface TutorialTarget {
  /** 已注册到 {@link GuideRegistry} 的引导目标 ID。 */
  id?: string
  /** 是否向下解析目标内部的实际可编辑文本输入控件。 */
  input?: boolean
  /** 传递给引导目标提供者的动态参数映射。 */
  params?: Record<string, number | string | undefined>
  /** 目标 DOM 的 CSS 选择器（支持 `$dialog`、`$page` 等内置占位前缀）。 */
  selector?: string
  /** 按去除首尾空白后的文本内容过滤匹配的候选元素。 */
  text?: string
}

/** 教程操作可建立或依赖的持续性界面上下文键名。 */
export type TutorialContextKey = 'template-edit'

/** 单步教程演示操作定义。 */
export interface TutorialOperation {
  /**
   * 演示执行的动作类型：
   * - `'click'`：点击目标控件；
   * - `'command'`：执行指定设计器命令；
   * - `'contextmenu'`：在目标上派发右键菜单事件；
   * - `'draw'`：模拟在画布绘制创建元素；
   * - `'input'`：向目标输入文本或勾选控件；
   * - `'inspect'`：仅高亮展示，不触发修改。
   */
  action: 'click' | 'command' | 'contextmenu' | 'draw' | 'input' | 'inspect'
  /** 执行 `command` 或 `draw` 动作时动态构造命令参数的函数。 */
  args?: (context: EditorContext) => unknown[]
  /** 教程气泡中展示的详细说明文案。 */
  body: string
  /** `action` 为 `'command'` 或 `'draw'` 时要执行的设计器命令 ID。 */
  command?: string
  /** `action: 'draw'` 时在画布上演示绘制轨迹的矩形区域（mm）。 */
  drawing?: {
    /** 绘制区域高度（mm）。 */
    height: number
    /** 绘制区域宽度（mm）。 */
    width: number
    /** 绘制区域左上角 X 坐标（mm）。 */
    x: number
    /** 绘制区域左上角 Y 坐标（mm）。 */
    y: number
  }
  /** 该操作产出的教程元素 ID，用于恢复选区并避免重放时重复创建。 */
  elementId?: string
  /** 流程分组编号：同组操作共享一段界面上下文，目标丢失时从组首重放以恢复。 */
  group?: number
  /** 操作步骤唯一标识。 */
  id: string
  /** 连续多字段输入列表；存在时按顺序逐项填写或点击。 */
  inputs?: {
    /** 当前输入项的目标定位。 */
    target: TutorialTarget
    /** 要填入的字符串值；省略时以点击控件处理。 */
    value?: string
  }[]
  /** 本操作建立的持续性界面状态，与 `requires` 配对用于在状态丢失时重建。 */
  provides?: TutorialContextKey
  /** 本操作依赖的持续性界面状态（如模板编辑模式），丢失时先重建再重放分组。 */
  requires?: TutorialContextKey
  /** 恢复该步骤前可选执行的自定义状态还原钩子。 */
  restore?: (context: EditorContext) => void
  /** 本步操作高亮与交互的目标定位。 */
  target: TutorialTarget
  /** 教程气泡中展示的步骤标题。 */
  title: string
  /** 单字段 `action: 'input'` 时填入的文本值。 */
  value?: string
}

/** 教程剧本：操作数组或按需生成操作数组的工厂函数。 */
export type TutorialScript = (() => TutorialOperation[]) | TutorialOperation[]

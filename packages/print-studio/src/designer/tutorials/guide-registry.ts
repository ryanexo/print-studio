import type { EditorContext } from '../context/editor-context'

/** 引导目标解析上下文：定位教程目标 DOM 元素时传入的运行时信息。 */
export interface GuideTargetContext {
  /** 当前设计器编辑器上下文。 */
  editor: EditorContext
  /** 教程步骤传递的动态参数（如目标元素 ID、字段键名等）。 */
  params: Readonly<Record<string, number | string | undefined>>
  /** 设计器视图根节点。 */
  root: HTMLElement
  /** 用于取消异步等待的中止信号。 */
  signal: AbortSignal
}

/** 引导目标定义：向 {@link GuideRegistry} 注册可供教程步骤定位的界面目标。 */
export interface GuideTarget {
  /** 当目标尚未挂载到 DOM 时触发的准备动作（如打开面板或切换页签），返回是否已挂载。 */
  ensureMounted?: (context: GuideTargetContext) => Promise<boolean>
  /** 确保目标滚动至可见区域或展开折叠容器，返回是否已可见。 */
  ensureVisible?: (context: GuideTargetContext) => Promise<boolean>
  /** 自定义定位函数，直接返回目标 DOM 元素；省略时使用 `selector` 查询。 */
  getElement?: (context: GuideTargetContext) => HTMLElement | null
  /** 引导目标唯一标识。 */
  id: string
  /** 用于在 `root` 下查找目标元素的 CSS 选择器。 */
  selector?: string
  /** 异步等待目标元素渲染出现并返回该元素。 */
  waitForElement?: (context: GuideTargetContext) => Promise<HTMLElement | null>
}

/** 面向外部插件暴露的引导目标上下文（不含内部 `editor` 实例）。 */
export type PluginGuideTargetContext = Omit<GuideTargetContext, 'editor'>

/** 外部插件注册引导目标时使用的目标定义。 */
export interface PluginGuideTarget {
  /** 当目标尚未挂载到 DOM 时触发的准备动作，返回是否已挂载。 */
  ensureMounted?: (context: PluginGuideTargetContext) => Promise<boolean>
  /** 确保目标可见的准备动作，返回是否已可见。 */
  ensureVisible?: (context: PluginGuideTargetContext) => Promise<boolean>
  /** 自定义定位函数，直接返回目标 DOM 元素；省略时使用 `selector` 查询。 */
  getElement?: (context: PluginGuideTargetContext) => HTMLElement | null
  /** 引导目标唯一标识。 */
  id: string
  /** 用于在 `root` 下查找目标元素的 CSS 选择器。 */
  selector?: string
  /** 异步等待目标元素渲染出现并返回该元素。 */
  waitForElement?: (
    context: PluginGuideTargetContext,
  ) => Promise<HTMLElement | null>
}

export class GuideRegistry {
  #entries = new Map<string, GuideTarget[]>()

  get(id: string): GuideTarget | undefined {
    return this.#entries.get(id)?.at(-1)
  }

  register(target: GuideTarget): () => void {
    if (!target.id) {
      throw new Error('Guide target ID is required')
    }

    const entries = this.#entries.get(target.id) ?? []
    entries.push(target)
    this.#entries.set(target.id, entries)

    return () => {
      const index = entries.indexOf(target)
      if (index < 0) {
        return
      }
      entries.splice(index, 1)
      if (entries.length === 0) {
        this.#entries.delete(target.id)
      }
    }
  }
}

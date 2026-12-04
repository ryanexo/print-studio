import type { DesignerSettings } from '../core/events'
import type { Designer, DesignerOptions } from '../designer-types'
import type { EditorContext } from './context/editor-context'
import type { PluginInput } from './plugins/types'
import type { DesignerPresets } from './presets'

/** 设计器启动阶段，按 `modules → designer → workspace → ready` 顺序推进。 */
export type StartupStage = 'designer' | 'modules' | 'ready' | 'workspace'

/** 设计器启动过程选项：自定义启动进度展示与失败重试。 */
export interface DesignerStartupOptions {
  /** 启动失败且失败视图保持挂载时，「重试」按钮执行的动作。 */
  onRetry?: () => Promise<void> | void
  /** 启动阶段变化回调；`stage` 取值见 {@link StartupStage}。 */
  onStageChange?: (stage: StartupStage) => void
  /** 隐藏内置加载 UI，由宿主自行展示启动进度。 */
  showLoading?: boolean
}

/** 设计器视图选项：控制挂载界面的能力与外观。 */
export interface DesignerViewOptions {
  /** 当前视图的类名前缀；缺省沿用设计器配置，默认为 `ps`。 */
  classPrefix?: string
  /** 启动时安装的插件列表。 */
  plugins?: PluginInput[]
  /** 预置数据源与页面模板。 */
  presets?: DesignerPresets
  /** 设计器设置覆盖项（网格、吸附、页面排列等），见 {@link DesignerSettings}。 */
  settings?: Partial<DesignerSettings>
  /** 启动进度与失败重试配置。 */
  startup?: DesignerStartupOptions
  /** 界面区块开关；缺省全部展示。 */
  ui?: {
    /** 底部信息条。 */
    infoBar?: boolean
    /** 顶部菜单栏。 */
    menuBar?: boolean
    /** 工具选项栏。 */
    optionsBar?: boolean
    /** 侧栏面板。 */
    panels?: boolean
    /** 工具栏。 */
    toolBar?: boolean
  }
  /** 视图容器的层叠顺序。 */
  zIndex?: number
}

/** `<PrintDesigner>` 组件的 props：视图选项叠加文档与存储等设计器配置。 */
export interface PrintDesignerProps
  extends
    DesignerViewOptions,
    Pick<
      DesignerOptions,
      | 'defaultPreferences'
      | 'elements'
      | 'initialDocument'
      | 'onSave'
      | 'parsers'
      | 'persistPreferences'
      | 'preferenceStorage'
      | 'rendering'
      | 'resources'
      | 'storage'
    > {
  /** 复用已有的编辑器上下文；缺省时组件自建。 */
  context?: EditorContext
  /** 复用已有的设计器门面实例；传入后组件挂载该实例的视图。 */
  studio?: Designer
}

/** 设计器宿主视图的挂载形态选项。 */
interface DesignerHostOptions {
  /** `standalone` 模式接管所在页面并应用设计系统样式；`iframe` 模式在 iframe 中渲染视图。 */
  mode?: 'iframe' | 'standalone'
  /** 在内置能力安装之后、工作区初始化之前执行宿主集成（如安装插件）。 */
  setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
}

/** 设计器宿主视图选项：挂载形态、视图开关与宿主回调。 */
export interface DesignerHostViewOptions
  extends DesignerHostOptions, DesignerViewOptions {
  /** 文档 dirty 状态变化回调。 */
  onDirtyChange?: (dirty: boolean) => void
  /** 设计器运行期错误回调（经错误运行时采集后转发）。 */
  onError?: (error: unknown) => void
}

/** `attachDesigner` 的选项：宿主视图选项叠加设计器创建配置。 */
export interface MountDesignerOptions
  extends DesignerHostViewOptions, DesignerOptions {
  /** 复用已有的设计器门面；缺省时按其余选项创建新实例。 */
  studio?: Designer
}

/** 设计器界面挂载选项；工作区创建选项在工作区创建时配置。 */
export interface DesignerMountOptions extends DesignerHostViewOptions {
  /** 挂载容器元素或 CSS 选择器；容器需要有明确高度。 */
  el: HTMLElement | string
}

/** 已挂载的设计器句柄：等待就绪、访问门面并卸载视图。 */
export interface MountedDesigner {
  /** 视图就绪承诺；启动失败或就绪前卸载时 reject。 */
  readonly ready: Promise<void>
  /** 设计器门面。 */
  readonly studio: Designer
  /** 卸载视图并释放资源；重复调用安全。 */
  unmount(): void
}

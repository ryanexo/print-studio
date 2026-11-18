import type { DesignerSettings } from '@/core/events'
import type { Designer, DesignerOptions } from '@/designer-types'

import type { EditorContext } from './context/editor-context'
import type { PluginInput } from './plugins/types'
import type { DesignerPresets } from './presets'

export interface DesignerViewOptions {
  plugins?: PluginInput[]
  presets?: DesignerPresets
  settings?: Partial<DesignerSettings>
  ui?: {
    infoBar?: boolean
    menuBar?: boolean
    optionsBar?: boolean
    panels?: boolean
    toolBar?: boolean
  }
  zIndex?: number
}

export interface PrintDesignerProps
  extends
    DesignerViewOptions,
    Pick<
      DesignerOptions,
      | 'elements'
      | 'initialDocument'
      | 'onSave'
      | 'parsers'
      | 'rendering'
      | 'storage'
    > {
  context?: EditorContext
  studio?: Designer
}

export interface MountDesignerOptions
  extends DesignerOptions, DesignerViewOptions {
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
  studio?: Designer
}

/** 设计器界面挂载选项；工作区创建选项在工作区创建时配置 */
export interface DesignerMountOptions extends DesignerViewOptions {
  /** 挂载容器元素或 CSS 选择器；容器需要有明确高度 */
  el: HTMLElement | string
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
}

export interface MountedDesigner {
  readonly ready: Promise<void>
  readonly studio: Designer
  unmount(): void
}

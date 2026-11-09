import type { DesignerSettings } from '@/core/events'
import type { DesignStudio, PrintStudioOptions } from '@/studio-types'

import type { EditorContext } from './context/editor-context'
import type { DesignerPlugin } from './plugins/types'
import type { DesignerPresets } from './presets'

export interface DesignerOptions {
  plugins?: DesignerPlugin[]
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
    DesignerOptions,
    Pick<
      PrintStudioOptions,
      | 'elements'
      | 'initialDocument'
      | 'onSave'
      | 'parsers'
      | 'rendering'
      | 'storage'
    > {
  context?: EditorContext
  studio?: DesignStudio
}

export interface MountPrintDesignerOptions
  extends DesignerOptions, PrintStudioOptions {
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
  studio?: DesignStudio
}

/** 设计器界面挂载选项；工作区创建选项在工作区创建时配置 */
export interface StudioMountOptions extends DesignerOptions {
  /** 挂载容器元素或 CSS 选择器；容器需要有明确高度 */
  el: HTMLElement | string
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
}

export interface MountedPrintDesigner {
  readonly ready: Promise<void>
  readonly studio: DesignStudio
  unmount(): void
}

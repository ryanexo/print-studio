import type { DesignerSettings } from '@/core/events'
import type { Designer, DesignerOptions } from '@/designer-types'

import type { EditorContext } from './context/editor-context'
import type { PluginInput } from './plugins/types'
import type { DesignerPresets } from './presets'

export type StartupStage =
  'designer' | 'locale' | 'modules' | 'ready' | 'workspace'

export interface DesignerStartupOptions {
  /** Optional action for the failure button when the failed view remains mounted. */
  onRetry?: () => Promise<void> | void
  onStageChange?: (stage: StartupStage) => void
  /** Hide the default loading UI and let the host display startup progress. */
  showLoading?: boolean
}

export interface DesignerViewOptions {
  plugins?: PluginInput[]
  presets?: DesignerPresets
  settings?: Partial<DesignerSettings>
  startup?: DesignerStartupOptions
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
      | 'locale'
      | 'localeMessages'
      | 'onSave'
      | 'parsers'
      | 'persistPreferences'
      | 'preferenceStorage'
      | 'rendering'
      | 'resources'
      | 'storage'
    > {
  context?: EditorContext
  studio?: Designer
}

interface DesignerHostOptions {
  /** Standalone mode owns the page and applies the design system to it. */
  mode?: 'iframe' | 'standalone'
  /** Install host integrations after built-ins and before language and workspace initialization. */
  setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
}

export interface MountDesignerOptions
  extends DesignerHostOptions, DesignerOptions, DesignerViewOptions {
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
  studio?: Designer
}

/** 设计器界面挂载选项；工作区创建选项在工作区创建时配置 */
export interface DesignerMountOptions
  extends DesignerHostOptions, DesignerViewOptions {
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

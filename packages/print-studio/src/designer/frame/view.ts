import { createApp, h } from 'vue'

import type {
  Designer,
  DesignerOptions,
  PreviewDialogOptions,
} from '../../designer-types'
import type { PrintPreviewSource } from '../components/dialogs/print-preview-source'
import type { EditorContext } from '../context/editor-context'
import type { StartupWorkspace } from '../startup/bootstrap'
import type { ThemeMode } from '../stores/types'
import type { DesignerViewOptions } from '../types'

import PrintDesigner from '../print-designer.vue'
import PrintPreview from '../print-preview.vue'

/** 设计器内部视图的初始化属性。 */
export interface DesignerViewProps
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

/** 设计器 iframe 视图的挂载属性，同时支持完整设计器模式与独立打印预览模式。 */
export interface DesignerFrameProps extends DesignerViewProps {
  /** 文档脏状态变化时触发的回调 */
  'onDirty-change'?: (dirty: boolean) => void
  /** 视图销毁时触发的清理回调 */
  onDispose(): void
  /** 视图运行过程中发生未捕获异常时触发的回调 */
  onError(error: unknown): void
  /** 视图初始化并就绪时触发的回调 */
  onReady?(): void
  /** 独立打印预览模式配置；传入时渲染打印预览而非完整设计器 */
  preview?: {
    /** 打印预览弹窗展示选项 */
    dialog?: PreviewDialogOptions
    /** 预览渲染失败时触发的错误回调 */
    onError?(error: unknown): void
    /** 预览 iframe 渲染完成时触发的回调，返回 iframe 元素与绑定告警列表 */
    onReady?(element: HTMLIFrameElement, warnings: string[]): void
    /** 打印预览数据源与操作接口 */
    source: PrintPreviewSource
    /** 预览界面的主题模式 */
    themeMode?: ThemeMode
    /** 预览渲染超时时间，单位 ms */
    timeoutMs?: number
  }
  /** 注册启动工作区句柄的回调 */
  registerWorkspace?(workspace: StartupWorkspace): void
  /** 设计器启动前的扩展安装钩子，可用于注册自定义插件 */
  setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
  /** 是否以独立模式运行 */
  standalone?: boolean
}

export function mountDesignerView(
  container: HTMLElement,
  props: DesignerFrameProps,
): () => void {
  const app = createApp({
    render() {
      if (props.preview) {
        return h(PrintPreview, props)
      }
      return h(PrintDesigner, props)
    },
  })
  app.config.errorHandler = (error) => {
    props.onError(error)
  }

  try {
    app.mount(container)
  } catch (error) {
    app.unmount()
    throw error
  }

  return () => app.unmount()
}

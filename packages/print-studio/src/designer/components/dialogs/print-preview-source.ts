import type { PrintDocument } from '../../../core/types'
import type { RenderExecutionOptions } from '../../../parser'

/** 独立打印预览使用的文档与打印数据快照。 */
export interface PrintPreviewSnapshot {
  /** 待预览的打印文档模型 */
  document: PrintDocument
  /** 注入模板的打印数据 */
  input: Record<string, unknown>
}

/** 打印预览弹窗所需的数据源、状态与操作接口。 */
export interface PrintPreviewSource {
  /** 捕获并上报预览过程中发生的异常 */
  capture(error: unknown): unknown
  /** 关闭打印预览 */
  close(): void
  /** 获取用于默认预览的示例数据 */
  getSampleInput?(): Record<string, unknown>
  /** 预览渲染时等待图片加载的超时时间，单位 ms */
  readonly imageLoadTimeoutMs?: number
  /** 预览文档的显示名称 */
  readonly name: string
  /** 触发指定窗口的打印操作 */
  print?(target: Window): void
  /** 使用指定打印数据渲染预览 HTML，返回渲染结果与绑定告警列表 */
  render(
    input: Record<string, unknown>,
    execution: RenderExecutionOptions & { signal: AbortSignal },
  ): Promise<{
    /** 渲染生成的完整 HTML 字符串 */
    html: string
    /** 渲染过程中产生的绑定或数据告警信息 */
    warnings: string[]
  }>
  /** 当前预览请求上下文；未打开预览时为 `undefined` */
  readonly request:
    | {
        /** 请求中附带的初始预览打印数据 */
        previewInput?: Record<string, unknown>
      }
    | undefined
  /** 预览源版本号，递增时触发重新渲染 */
  readonly revision: number
  /** 是否在预览界面中展示打印数据编辑区 */
  readonly showPrintData?: boolean
}

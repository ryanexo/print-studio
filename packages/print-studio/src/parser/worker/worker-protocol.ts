import type { RenderProgress } from '../../core/render/render-task'
import type { PrintDocument } from '../../core/types'
import type { Translations } from '../../locales/types'
import type { HtmlParseOptions } from '../html/html-parser'

import { DesignerException } from '../../core/errors'

/** 主线程 → worker 的渲染请求。 */
export interface RenderWorkerRequest {
  /** 请求编号，用于关联响应。 */
  id: number
  /** 当前语言环境及其翻译资源，供 worker 内 i18n 使用。 */
  locale: {
    /** 回退语言的代码。 */
    fallback: string
    /** 回退语言的翻译资源。 */
    fallbackMessages: Translations
    /** 当前语言的翻译资源。 */
    messages: Translations
    /** 当前语言的代码。 */
    name: string
  }
  /** 渲染任务内容。 */
  task: {
    /** 待渲染的打印文档。 */
    document: PrintDocument
    /** 打印数据；`undefined` 表示按原始模板渲染。 */
    input?: Record<string, unknown>
    /** 任务类型：`html` 输出完整 HTML；`prepare` 仅做数据展开与分页准备。 */
    kind: 'html' | 'prepare'
    /** HTML 解析选项。 */
    options?: HtmlParseOptions
  }
}

/** 跨 worker 传递的失败描述：可结构化克隆的异常快照。 */
export interface RenderWorkerFailure {
  /** 领域异常的错误码；非领域错误缺省。 */
  code?: string
  /** `domain` 为 DesignerException，`error` 为普通 Error。 */
  kind: 'domain' | 'error'
  /** 错误消息。 */
  message: string
  /** 原始调用栈。 */
  stack?: string
  /** 面向用户的领域异常消息。 */
  userMessage?: string
}

/** worker → 主线程的检查点响应：worker 暂停让出，等待主线程续跑指令。 */
export interface RenderWorkerCheckpoint {
  /** 暂停处的检查点编号。 */
  checkpoint: number
  /** 对应的请求编号。 */
  id: number
  /** 暂停前累计的渲染进度。 */
  progress?: RenderProgress
}

/** 主线程 → worker 的续跑指令。 */
export interface RenderWorkerContinue {
  /** 对应的请求编号。 */
  id: number
  /** 要恢复的检查点编号。 */
  resume: number
}

/** 渲染任务的成功输出：完整 HTML，或准备后的文档。 */
export type RenderWorkerOutput =
  | {
      /** 展开与分页准备后的打印文档。 */
      document: PrintDocument
      /** 输出种类标记：准备后的文档。 */
      kind: 'prepare'
      /** 展开过程中的告警消息。 */
      warnings: string[]
    }
  | {
      /** 渲染得到的完整 HTML 文档。 */
      html: string
      /** 输出种类标记：HTML。 */
      kind: 'html'
      /** 渲染过程中的告警消息。 */
      warnings: string[]
    }

/** worker 对单个请求的最终响应（成功或失败）。 */
export type RenderWorkerResponse =
  | {
      /** 失败描述。 */
      error: RenderWorkerFailure
      /** 对应的请求编号。 */
      id: number
      /** 成功标记：失败。 */
      ok: false
    }
  | {
      /** 对应的请求编号。 */
      id: number
      /** 成功标记：成功。 */
      ok: true
      /** 任务的输出内容。 */
      output: RenderWorkerOutput
    }

/** 将异常序列化为可结构化克隆的失败描述，供 worker 与主线程之间传递。 */
export function serializeRenderError(error: unknown): RenderWorkerFailure {
  if (error instanceof DesignerException) {
    return {
      code: error.code,
      kind: 'domain',
      message: error.message,
      stack: error.stack,
      userMessage: error.userMessage,
    }
  }

  return {
    kind: 'error',
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  }
}

/** 将失败描述还原为 Error 实例：领域失败还原为携带错误码的 DesignerException。 */
export function restoreRenderError(failure: RenderWorkerFailure): Error {
  const error =
    failure.kind === 'domain'
      ? new DesignerException(failure.userMessage ?? failure.message, {
          code: failure.code,
          detail: failure.message,
        })
      : new Error(failure.message)

  if (failure.stack) {
    error.stack = failure.stack
  }

  return error
}

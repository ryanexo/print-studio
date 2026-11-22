import type {
  ErrorDecision,
  ErrorEvent,
  ErrorRule,
  ErrorRuntime,
} from '@/components/error-fallback/core'
import type { EditorContext } from '@/designer/context/editor-context'
import type { DesignerPlugin } from '@/designer/plugins/types'

import { createErrorRuntime } from '@/components/error-fallback/core'
import { isDesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

/** 同文案提示的最小间隔（ms）：拖拽 / 渲染等高频路径防 toast 风暴 */
const TOAST_THROTTLE_MS = 2000
/** 意外错误的通用提示：使用者无感知细节，开发者看控制台堆栈 */
const UNEXPECTED_ERROR_KEY = 'designer.errorHandling.unexpectedErrorMessage'

let runtimeSingleton: ErrorRuntime | null = null

/** 全局错误运行时单例（Vue / 浏览器适配器、ErrorBoundary、store 初始化共用） */
export function getErrorRuntime(): ErrorRuntime {
  if (!runtimeSingleton) {
    runtimeSingleton = createErrorRuntime({
      report: reportCapturedError,
    })
  }
  return runtimeSingleton
}

/**
 * report 回调：处理决定 `report !== false` 时调用。dev 输出错误与完整堆栈到
 * console 便于定位；生产环境不输出。
 */
function reportCapturedError(event: ErrorEvent, decision: ErrorDecision): void {
  if (import.meta.env.DEV) {
    console.error(`[error:${event.context.source}]`, event.error, decision.code)
  }
}

/**
 * 领域异常规则：DesignerException 携带 userMessage → 直接 toast 给使用者。
 * 同文案 2s 内去重，防高频路径刷屏；report 关闭（细节已由 dev 的 console.warn 呈现）。
 */
function createToastErrorRule(ctx: EditorContext): ErrorRule {
  const lastShownAt = new Map<string, number>()

  function shouldShow(message: string, now: number): boolean {
    const previous = lastShownAt.get(message)
    if (previous !== undefined && now - previous < TOAST_THROTTLE_MS) {
      return false
    }
    lastShownAt.set(message, now)
    return true
  }

  return {
    handle: async function handle(event: ErrorEvent) {
      const exception = event.error
      if (!isDesignerException(exception)) {
        // match 已保证进入这里是领域异常；防御分支兜住类型收窄之外的未知形态
        const skippedDecision: ErrorDecision = {
          code: 'designer-toast-skipped',
          handled: true,
          report: false,
        }
        return skippedDecision
      }
      if (import.meta.env.DEV) {
        console.warn(`[error:${event.context.source}]`, exception)
      }
      if (shouldShow(exception.userMessage, Date.now())) {
        ctx.store().ui.toast(exception.userMessage, 'error')
      }
      const decision: ErrorDecision = {
        code: 'designer-toast',
        handled: true,
        report: false,
      }
      return decision
    },
    match: function match(event: ErrorEvent) {
      return isDesignerException(event.error)
    },
  }
}

/**
 * 意外错误规则（兜底匹配一切）：编程错误无用户文案 → 限流通用提示，
 * 堆栈细节交给 report（dev console.error）。注册顺序在领域规则之后。
 */
function createUnexpectedErrorRule(ctx: EditorContext): ErrorRule {
  let lastShownAt = 0

  return {
    handle: async function handle() {
      const now = Date.now()
      if (now - lastShownAt >= TOAST_THROTTLE_MS) {
        lastShownAt = now
        ctx.store().ui.toast(trans(UNEXPECTED_ERROR_KEY), 'error')
      }
      const decision: ErrorDecision = {
        code: 'unexpected-toast',
        handled: true,
      }
      return decision
    },
    match: function match() {
      return true
    },
  }
}

/**
 * 异常展示策略插件：设计器异常展示的统一生效处。
 *
 * 在错误运行时前置领域异常规则（携带 `userMessage` 的 DesignerException 直接
 * toast，同文案 2 秒内去重）与意外错误兜底规则（限流通用提示），并把
 * `command:error` 事件桥接进错误运行时。
 */
export const errorHandlingPlugin: DesignerPlugin = {
  get description() {
    return trans('designer.errorHandling.pluginDescription')
  },
  name: 'builtin:error-handling',
  setup: function setup(ctx) {
    const runtime = ctx.errors

    // 规则顺序（runtime 内）：toast → SilentException（默认）→ 意外错误兜底。
    // toast 前置保证领域文案优先命中；SilentException 保持在兜底之前，
    // 避免「有意静默的中止」被当作意外错误弹提示。
    const removeToastRule = runtime.addRule(createToastErrorRule(ctx), {
      prepend: true,
    })
    const removeUnexpectedRule = runtime.addRule(createUnexpectedErrorRule(ctx))

    // 命令层是异常收口：registry 捕获后广播 command:error，此处桥接进 runtime
    const offCommandError = ctx.events.on('command:error', (payload) => {
      void ctx.errors.capture(payload.error, {
        metadata: { commandId: payload.id },
        source: 'command',
      })
    })

    return function dispose() {
      removeToastRule()
      removeUnexpectedRule()
      offCommandError()
    }
  },
}

import { silentExceptionRule } from './rules/silent-exception'

/** 错误的来源信息，汇入 {@link ErrorRuntime} 时附带。 */
export interface ErrorContext {
  /** 补充信息，如 Vue 的错误来源描述。 */
  info?: string
  /** 额外上下文数据。 */
  metadata?: Readonly<Record<string, unknown>>
  /** 错误来源标识，如 `'vue.boundary'`、`'browser.error'`、`'manual'`。 */
  source: string
}

/** 汇入错误运行时的错误事件。 */
export interface ErrorEvent {
  /** 错误来源信息。 */
  context: ErrorContext
  /** 捕获到的错误值。 */
  error: unknown
}

/** 错误规则对错误事件的处理决定。 */
export interface ErrorDecision {
  /** 处理分类机器码。 */
  code?: string
  /** 附加数据，供上报或监听方使用。 */
  data?: unknown
  /** 错误是否已被处理。 */
  handled: boolean
  /** 是否执行上报；传 `false` 跳过上报。 */
  report?: boolean
}

/** `capture` 的处理结果：处理决定附上重复捕获标记。 */
export interface ErrorResult extends ErrorDecision {
  /** 同一错误对象是否已被捕获过。 */
  duplicate: boolean
}

/** 错误处理规则：匹配错误事件并给出处理决定，首个匹配的规则生效。 */
export interface ErrorRule {
  /** 处理事件并返回决定。 */
  handle(event: ErrorEvent): ErrorDecision | Promise<ErrorDecision>
  /** 是否由本规则处理该事件。 */
  match(event: ErrorEvent): boolean
}

/** 创建 {@link ErrorRuntime} 的选项。 */
export interface ErrorRuntimeOptions {
  /** 是否附加内置规则（静默异常规则）；缺省为 `true`。 */
  defaultRules?: boolean
  /** 处理链自身出错时的兜底回调；缺省输出到 console。 */
  onFailure?(failure: unknown, event: ErrorEvent): Promise<void> | void
  /** 错误事件的上报回调（`decision.report !== false` 时调用）；缺省对未处理错误输出到 console。 */
  report?(event: ErrorEvent, decision: ErrorDecision): Promise<void> | void
  /** 初始规则列表，按顺序匹配。 */
  rules?: readonly ErrorRule[]
}

/**
 * 全局唯一错误出口：统一接收设计器异常并按规则处理、上报。
 *
 * 命令异常经 `command:error` 自动汇入，组件树错误经 {@link ErrorBoundary}
 * 或 Vue errorHandler 汇入，独立异步任务显式调用 `capture` 汇入。
 */
export interface ErrorRuntime {
  /** 追加规则，`prepend: true` 时插入最前优先匹配；返回移除函数。 */
  addRule(rule: ErrorRule, options?: { prepend?: boolean }): () => void
  /** 捕获错误并按规则处理；同一错误对象重复捕获时返回带 `duplicate` 标记的首次结果。 */
  capture(error: unknown, context?: ErrorContext): Promise<ErrorResult>
  /** 订阅错误事件；返回取消订阅函数。 */
  subscribe(listener: (event: ErrorEvent) => void): () => void
}

/**
 * 创建错误运行时：设计器实例与宿主应用共享同一错误出口。
 *
 * @param options - 规则、上报与兜底回调配置。
 * @returns 错误运行时实例。
 *
 * @example
 * ```ts
 * const errors = createErrorRuntime({
 *   report(event) {
 *     console.error('输出失败', event.context.source, event.error)
 *   },
 * })
 * const studio = createDesigner({ errors })
 * ```
 */
export function createErrorRuntime(
  options: ErrorRuntimeOptions = {},
): ErrorRuntime {
  const initialRules = [...(options.rules ?? [])]

  if (options.defaultRules !== false) {
    initialRules.push(silentExceptionRule)
  }

  const rules = initialRules.map((rule) => {
    return { rule }
  })
  const captured = new WeakMap<object, Promise<ErrorResult>>()
  const listeners = new Set<(event: ErrorEvent) => void>()

  async function notifyFailure(failure: unknown, event: ErrorEvent) {
    try {
      if (options.onFailure) {
        await options.onFailure(failure, event)
      } else {
        console.error(failure)
      }
    } catch (secondaryFailure) {
      console.error(secondaryFailure)
    }
  }

  async function process(event: ErrorEvent): Promise<ErrorResult> {
    const currentListeners = [...listeners]
    for (const listener of currentListeners) {
      try {
        listener(event)
      } catch (failure) {
        await notifyFailure(failure, event)
      }
    }

    let decision: ErrorDecision = { handled: false }

    for (const entry of rules.slice()) {
      try {
        if (entry.rule.match(event)) {
          decision = await entry.rule.handle(event)
          break
        }
      } catch (failure) {
        await notifyFailure(failure, event)
      }
    }

    try {
      if (decision.report === false) {
        return { ...decision, duplicate: false }
      }

      if (options.report) {
        await options.report(event, decision)
      } else if (!decision.handled) {
        console.error(event.error)
      }
    } catch (failure) {
      await notifyFailure(failure, event)
    }

    return { ...decision, duplicate: false }
  }

  function capture(
    error: unknown,
    context: ErrorContext = { source: 'manual' },
  ): Promise<ErrorResult> {
    const event: ErrorEvent = { context, error }
    const isObject =
      (typeof error === 'object' && error !== null) ||
      typeof error === 'function'

    if (!isObject) {
      return process(event)
    }

    const existing = captured.get(error)

    if (existing) {
      return existing.then((result) => {
        return { ...result, duplicate: true }
      })
    }

    const task = Promise.resolve().then(() => {
      return process(event)
    })
    captured.set(error, task)

    return task
  }

  function addRule(rule: ErrorRule, configuration?: { prepend?: boolean }) {
    const entry = { rule }

    if (configuration?.prepend) {
      rules.unshift(entry)
    } else {
      rules.push(entry)
    }

    return function removeRule() {
      const index = rules.indexOf(entry)

      if (index !== -1) {
        rules.splice(index, 1)
      }
    }
  }

  function subscribe(listener: (event: ErrorEvent) => void): () => void {
    listeners.add(listener)

    return () => {
      listeners.delete(listener)
    }
  }

  return { addRule, capture, subscribe }
}

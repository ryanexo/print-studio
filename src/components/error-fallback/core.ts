import { silentExceptionRule } from './rules/silent-exception'

export interface ErrorContext {
  source: string
  info?: string
  metadata?: Readonly<Record<string, unknown>>
}

export interface ErrorEvent {
  error: unknown
  context: ErrorContext
}

export interface ErrorDecision {
  handled: boolean
  report?: boolean
  code?: string
  data?: unknown
}

export interface ErrorResult extends ErrorDecision {
  duplicate: boolean
}

export interface ErrorRule {
  match(event: ErrorEvent): boolean
  handle(event: ErrorEvent): ErrorDecision | Promise<ErrorDecision>
}

export interface ErrorRuntimeOptions {
  rules?: readonly ErrorRule[]
  defaultRules?: boolean
  report?(event: ErrorEvent, decision: ErrorDecision): void | Promise<void>
  onFailure?(failure: unknown, event: ErrorEvent): void | Promise<void>
}

export interface ErrorRuntime {
  capture(error: unknown, context?: ErrorContext): Promise<ErrorResult>
  addRule(rule: ErrorRule, options?: { prepend?: boolean }): () => void
}

export function createErrorRuntime(
  options: ErrorRuntimeOptions = {},
): ErrorRuntime {
  const initialRules = [...(options.rules ?? [])]

  if (options.defaultRules !== false) {
    initialRules.push(silentExceptionRule)
  }

  const rules = initialRules.map(function createEntry(rule) {
    return { rule }
  })
  const pending = new WeakMap<object, Promise<ErrorResult>>()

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
    let decision: ErrorDecision = { handled: false }

    for (const entry of [...rules]) {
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
    const event: ErrorEvent = { error, context }
    const isObject =
      (typeof error === 'object' && error !== null) ||
      typeof error === 'function'

    if (!isObject) {
      return process(event)
    }

    const existing = pending.get(error)

    if (existing) {
      return existing.then(function duplicate(result) {
        return { ...result, duplicate: true }
      })
    }

    const task = Promise.resolve().then(function processDeferred() {
      return process(event)
    })
    pending.set(error, task)

    void task.then(function release() {
      pending.delete(error)
    })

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

  return { capture, addRule }
}

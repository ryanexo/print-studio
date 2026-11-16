import { silentExceptionRule } from './rules/silent-exception'

export interface ErrorContext {
  info?: string
  metadata?: Readonly<Record<string, unknown>>
  source: string
}

export interface ErrorEvent {
  context: ErrorContext
  error: unknown
}

export interface ErrorDecision {
  code?: string
  data?: unknown
  handled: boolean
  report?: boolean
}

export interface ErrorResult extends ErrorDecision {
  duplicate: boolean
}

export interface ErrorRule {
  handle(event: ErrorEvent): ErrorDecision | Promise<ErrorDecision>
  match(event: ErrorEvent): boolean
}

export interface ErrorRuntimeOptions {
  defaultRules?: boolean
  onFailure?(failure: unknown, event: ErrorEvent): Promise<void> | void
  report?(event: ErrorEvent, decision: ErrorDecision): Promise<void> | void
  rules?: readonly ErrorRule[]
}

export interface ErrorRuntime {
  addRule(rule: ErrorRule, options?: { prepend?: boolean }): () => void
  capture(error: unknown, context?: ErrorContext): Promise<ErrorResult>
  subscribe(listener: (event: ErrorEvent) => void): () => void
}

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

import { describe, expect, it, vi } from 'vitest'

import type { StartupStage } from '../startup/pipeline'

import { StartupContext } from '../startup/context'
import { StartupLifecycle } from '../startup/lifecycle'
import { StartupPipeline } from '../startup/pipeline'

describe('startup lifecycle', () => {
  it('releases resources once in reverse acquisition order even when cleanup fails', () => {
    const lifecycle = new StartupLifecycle()
    const calls: string[] = []
    const failure = new Error('cleanup failed')
    lifecycle.defer(() => calls.push('first'))
    lifecycle.defer(() => {
      calls.push('second')
      throw failure
    })
    lifecycle.defer(() => calls.push('third'))

    expect(() => lifecycle.dispose()).toThrow(failure)
    expect(calls).toEqual(['third', 'second', 'first'])
    lifecycle.dispose()
    expect(calls).toHaveLength(3)
  })

  it('preserves both the startup failure and cleanup failure', () => {
    const lifecycle = new StartupLifecycle()
    const startupFailure = new Error('startup failed')
    const cleanupFailure = new Error('cleanup failed')
    lifecycle.defer(() => {
      throw cleanupFailure
    })

    let caught: unknown
    try {
      lifecycle.rollback(startupFailure)
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(AggregateError)
    expect((caught as AggregateError).errors).toEqual([
      startupFailure,
      cleanupFailure,
    ])
  })
})

describe('startup pipeline', () => {
  it('waits for a stage before continuing and stops after a failure', async () => {
    const context = new StartupContext({})
    const calls: string[] = []
    const failure = new Error('plugin failed')
    const release = vi.fn()
    let finishFirst: () => void = () => {}
    const stages: StartupStage[] = [
      {
        async run() {
          await new Promise<void>((resolve) => {
            finishFirst = resolve
          })
          context.lifecycle.defer(release)
          calls.push('first')
        },
      },
      {
        run() {
          calls.push('second')
          throw failure
        },
      },
      {
        run() {
          calls.push('third')
        },
      },
    ]
    const pipeline = new StartupPipeline(stages)
    const running = pipeline.run(context)
    expect(calls).toEqual([])
    finishFirst()

    await expect(running).rejects.toBe(failure)
    expect(calls).toEqual(['first', 'second'])
    expect(release).toHaveBeenCalledOnce()
  })

  it('keeps successful resources until the application is disposed', async () => {
    const context = new StartupContext({})
    const release = vi.fn()
    const pipeline = new StartupPipeline([
      { run: () => context.lifecycle.defer(release) },
    ])

    await pipeline.run(context)
    expect(release).not.toHaveBeenCalled()
    context.lifecycle.dispose()
    expect(release).toHaveBeenCalledOnce()
  })
})

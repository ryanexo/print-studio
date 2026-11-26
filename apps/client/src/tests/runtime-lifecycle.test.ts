import { describe, expect, it, vi } from 'vitest'

import { createServiceContainer } from '../main/application/service-container'

interface TestServices {
  queue: { stop(): Promise<void> }
  repository: { close(): void }
  server: { close(): Promise<void> }
}

describe('service container lifecycle', () => {
  it('injects registered dependencies and releases services in reverse order', async () => {
    const events: string[] = []
    const services = createServiceContainer<TestServices>()
    const repository = { close: () => events.push('repository') }
    const queue = {
      async stop() {
        events.push('queue')
      },
    }
    const server = {
      async close() {
        events.push('server')
      },
    }

    services.register(
      'repository',
      [],
      () => repository,
      (value) => value.close(),
    )
    services.register(
      'queue',
      ['repository'],
      (dependencies) => {
        expect(dependencies.repository).toBe(repository)
        return queue
      },
      (value) => value.stop(),
    )
    services.register(
      'server',
      [],
      () => server,
      (value) => value.close(),
    )

    const startup = services.start()
    expect(services.start()).toBe(startup)
    await startup
    expect(services.get('queue')).toBe(queue)

    const shutdown = services.close()
    expect(services.close()).toBe(shutdown)
    await shutdown
    expect(events).toEqual(['server', 'queue', 'repository'])
    expect(() => services.get('queue')).toThrow('Service is unavailable')
  })

  it('rolls back initialized services after a factory fails', async () => {
    const events: string[] = []
    const services = createServiceContainer<TestServices>()
    const startupError = new Error('server failed')
    const serverFactory = vi.fn(() => {
      throw startupError
    })

    services.register(
      'repository',
      [],
      () => {
        return { close: () => events.push('repository') }
      },
      (repository) => repository.close(),
    )
    services.register(
      'queue',
      [],
      () => {
        return {
          async stop() {
            events.push('queue')
          },
        }
      },
      (queue) => queue.stop(),
    )
    services.register('server', [], serverFactory)

    await expect(services.start()).rejects.toBe(startupError)
    expect(serverFactory).toHaveBeenCalledOnce()
    expect(events).toEqual(['queue', 'repository'])
    expect(() => services.get('repository')).toThrow('Service is unavailable')
    await expect(services.close()).rejects.toBe(startupError)
  })

  it('preserves startup and cleanup errors while continuing rollback', async () => {
    const events: string[] = []
    const startupError = new Error('server failed')
    const cleanupError = new Error('queue failed to stop')
    const services = createServiceContainer<TestServices>()
    services.register(
      'repository',
      [],
      () => {
        return { close: () => events.push('repository') }
      },
      (repository) => repository.close(),
    )
    services.register(
      'queue',
      [],
      () => {
        return {
          async stop() {
            events.push('queue')
            throw cleanupError
          },
        }
      },
      (queue) => queue.stop(),
    )
    services.register('server', [], () => {
      throw startupError
    })

    const failure = await services.start().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(AggregateError)
    const aggregate = failure as AggregateError
    expect(aggregate.errors[0]).toBe(startupError)
    expect(aggregate.errors[1]).toBeInstanceOf(AggregateError)
    expect((aggregate.errors[1] as AggregateError).errors).toEqual([
      cleanupError,
    ])
    expect(events).toEqual(['queue', 'repository'])
  })

  it('continues closing after an asynchronous disposal fails', async () => {
    const events: string[] = []
    const cleanupError = new Error('server failed to close')
    const services = createServiceContainer<TestServices>()
    services.register(
      'repository',
      [],
      () => {
        return { close: () => events.push('repository') }
      },
      (repository) => repository.close(),
    )
    services.register(
      'queue',
      [],
      () => {
        return {
          async stop() {
            events.push('queue')
          },
        }
      },
      (queue) => queue.stop(),
    )
    services.register(
      'server',
      [],
      () => {
        return {
          async close() {
            events.push('server')
            throw cleanupError
          },
        }
      },
      (server) => server.close(),
    )
    await services.start()

    const shutdown = services.close()
    expect(services.close()).toBe(shutdown)
    const failure = await shutdown.catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(AggregateError)
    expect((failure as AggregateError).errors).toEqual([cleanupError])
    expect(events).toEqual(['server', 'queue', 'repository'])
  })

  it('releases services even when disconnecting external requests fails', async () => {
    const events: string[] = []
    const cleanupError = new Error('Could not disconnect requests')
    const services = createServiceContainer<TestServices>(() => {
      events.push('ingress')
      throw cleanupError
    })
    services.register(
      'repository',
      [],
      () => {
        return { close: () => events.push('repository') }
      },
      (repository) => repository.close(),
    )
    await services.start()

    const shutdown = services.close()
    await expect(shutdown).rejects.toMatchObject({ errors: [cleanupError] })
    expect(services.close()).toBe(shutdown)
    expect(events).toEqual(['ingress', 'repository'])
  })

  it('waits for an in-flight factory and stops starting additional services', async () => {
    const events: string[] = []
    const services = createServiceContainer<TestServices>()
    let finish!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const inFactory = new Promise<void>((resolve) => {
      started = resolve
    })
    const queueFactory = vi.fn()
    services.register(
      'repository',
      [],
      async () => {
        started()
        await gate
        return { close: () => events.push('repository') }
      },
      (repository) => repository.close(),
    )
    services.register('queue', [], queueFactory)

    const startup = services.start()
    await inFactory
    const shutdown = services.close()
    expect(() => services.register('server', [], vi.fn())).toThrow(
      'Cannot register services after startup begins',
    )
    finish()
    await expect(startup).rejects.toThrow('Service startup was canceled')
    await shutdown
    expect(queueFactory).not.toHaveBeenCalled()
    expect(events).toEqual(['repository'])
  })

  it('rejects dependencies that have not been registered yet', () => {
    const services = createServiceContainer<TestServices>()
    expect(() => services.register('queue', ['repository'], vi.fn())).toThrow(
      'Service queue requires an earlier registration: repository',
    )
    expect(() => services.register('queue', ['queue'], vi.fn())).toThrow(
      'Service queue requires an earlier registration: queue',
    )
  })

  it('rejects duplicate registrations and registration after shutdown', async () => {
    const services = createServiceContainer<TestServices>()
    services.register('repository', [], () => {
      return { close() {} }
    })
    expect(() =>
      services.register('repository', [], () => {
        return { close() {} }
      }),
    ).toThrow('Service is already registered')
    const shutdown = services.close()
    expect(() => services.register('queue', [], vi.fn())).toThrow(
      'Cannot register services after startup begins',
    )
    await shutdown
    await expect(services.start()).rejects.toThrow(
      'Service container has been stopped',
    )
  })
})

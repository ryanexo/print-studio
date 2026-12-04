import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import { createErrorRuntime } from '../../components/error-fallback/core'
import { ErrorBoundary } from '../../components/error-fallback/ErrorBoundary'
import { DesignerException } from '../../core/errors'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { createEditorContext } from '../context/editor-context'

registerBuiltinElements()

const contexts: ReturnType<typeof createEditorContext>[] = []

afterEach(() => {
  for (const ctx of contexts.splice(0)) {
    ctx.dispose?.()
  }
  vi.restoreAllMocks()
})

function createContext() {
  const ctx = createEditorContext()
  contexts.push(ctx)
  return ctx
}

describe('error propagation', () => {
  it('reports theme preference failures through the shared error runtime', async () => {
    const readFailure = new Error('Theme preference read failed')
    const writeFailure = new Error('Theme preference write failed')
    const report = vi.fn()
    const ctx = createEditorContext({
      errors: createErrorRuntime({ report }),
      persistPreferences: true,
      preferenceStorage: {
        get(key) {
          if (key === 'print-studio:theme-mode') {
            throw readFailure
          }
          return null
        },
        set() {
          throw writeFailure
        },
      },
    })
    contexts.push(ctx)

    expect(ctx.store().ui.themeMode).toBe('system')
    ctx.store().ui.setThemeMode('light')
    await flushPromises()

    expect(ctx.store().ui.themeMode).toBe('light')
    expect(report.mock.calls.map(([event]) => event.error)).toEqual([
      readFailure,
      writeFailure,
    ])
    expect(
      report.mock.calls.every(
        ([event]) => event.context.source === 'ui.preferences',
      ),
    ).toBe(true)
  })

  it('retains fallback rendering for component render failures', async () => {
    const failure = new Error('Render failed')
    const report = vi.fn()
    const wrapper = mount(ErrorBoundary, {
      props: { runtime: createErrorRuntime({ report }) },
      slots: {
        default: () =>
          h(
            defineComponent({
              render() {
                throw failure
              },
            }),
          ),
        fallback: () => h('div', 'Unavailable'),
      },
    })
    await flushPromises()
    expect(wrapper.text()).toBe('Unavailable')
    expect(report).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('rejects nested commands, stops subsequent work and reports the error once', async () => {
    const ctx = createContext()
    const failure = new DesignerException('Failed')
    const toast = vi.spyOn(ctx.store().ui, 'toast')
    const events: string[] = []
    const afterCommand = vi.fn()
    const stopWatchingEvents = ctx.events.on('*', (type) => {
      events.push(type)
    })
    ctx.commands.register({
      id: 'test.child',
      run: () => {
        throw failure
      },
      title: 'Child',
    })
    ctx.commands.register({
      id: 'test.parent',
      run: async () => {
        await ctx.commands.execute('test.child')
        afterCommand()
      },
      title: 'Parent',
    })

    try {
      await expect(ctx.commands.execute('test.parent')).rejects.toBe(failure)
      await flushPromises()
      await ctx.errors.capture(failure, { source: 'outer-boundary' })
    } finally {
      stopWatchingEvents()
    }

    expect(afterCommand).not.toHaveBeenCalled()
    expect(events.filter((type) => type.startsWith('command:'))).toEqual([
      'command:before',
      'command:before',
      'command:error',
      'command:error',
    ])
    expect(toast).toHaveBeenCalledExactlyOnceWith('Failed', 'error')
  })

  it('consumes failures only through the UI dispatch entry', async () => {
    const ctx = createContext()
    const failure = new DesignerException('Dispatch failed')
    ctx.commands.register({
      id: 'test.failure',
      run: async () => {
        throw failure
      },
      title: 'Failure',
    })
    await expect(ctx.commands.dispatch('test.failure')).resolves.toBeUndefined()
    await expect(ctx.commands.execute('test.missing')).rejects.toThrow()
    await expect(ctx.commands.dispatch('test.missing')).resolves.toBeUndefined()
  })

  it('waits for delegated guide deletion and propagates its failure', async () => {
    const ctx = createContext()
    const page = ctx.store().page.active
    if (!page) {
      throw new Error('Missing page')
    }
    const guide = ctx.store().guide.add(page.id, 'horizontal', 10)
    if (!guide) {
      throw new Error('Missing guide')
    }
    ctx.store().selection.selectGuide(guide.id)
    const failure = new DesignerException('Delete failed')
    ctx.commands.register({
      id: 'guide.delete',
      run: async () => {
        await Promise.resolve()
        throw failure
      },
      title: 'Delete',
    })
    await expect(ctx.commands.execute('edit.delete')).rejects.toBe(failure)
  })

  it('deduplicates completed captures by error identity within each runtime', async () => {
    const report = vi.fn()
    const errors = createErrorRuntime({ report })
    const failure = new Error('Failed')
    expect(await errors.capture(failure)).toMatchObject({ duplicate: false })
    expect(await errors.capture(failure)).toMatchObject({ duplicate: true })
    expect(report).toHaveBeenCalledOnce()
    await errors.capture(new Error('Failed'))
    expect(report).toHaveBeenCalledTimes(2)
    const other = createErrorRuntime({ report })
    await other.capture(failure)
    expect(report).toHaveBeenCalledTimes(3)
  })
})

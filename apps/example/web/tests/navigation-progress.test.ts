import NProgress from 'nprogress'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { registerNavigationProgress } from '../src/router/guards/navigation-progress'

vi.mock('nprogress', () => {
  return {
    default: { configure: vi.fn(), done: vi.fn(), start: vi.fn() },
  }
})

describe('navigation progress', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each(['success', 'abort', 'error'])('completes on %s', async (outcome) => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ component: {}, path: '/' }],
    })
    registerNavigationProgress(router)
    const error = new Error('navigation failed')
    router.beforeResolve(() => {
      if (outcome === 'error') {
        throw error
      }
      return outcome !== 'abort'
    })

    if (outcome === 'error') {
      await expect(router.push('/')).rejects.toBe(error)
    } else {
      await router.push('/')
    }

    expect(NProgress.start).toHaveBeenCalledTimes(1)
    expect(NProgress.done).toHaveBeenCalledTimes(1)
  })
})

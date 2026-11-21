import { afterEach, describe, expect, it, vi } from 'vitest'
// @vitest-environment jsdom
import { nextTick } from 'vue'

import { createSeedDocument } from '@/core/document-model'
import { createEditorContext } from '@/designer/context/editor-context'

import type { SaasClient } from '../types'

import { createSaasPlugin } from '../plugin'

afterEach(() => {
  vi.useRealTimers()
})

describe('SaaS persistence', () => {
  it('debounces edits, preserves the last revision and skips temporary documents', async () => {
    vi.useFakeTimers()
    const context = createEditorContext()
    const initial = context.store().document.getDocument()
    const saveWorkspace = vi.fn(async (revision: number) => {
      return { document: initial, revision: revision + 1, updatedAt: 1 }
    })
    const client = { saveWorkspace } as unknown as SaasClient
    context.plugins.use(
      createSaasPlugin(client, {
        initialRevision: 7,
        initialSnapshot: initial,
        preferences: false,
        saveDelayMs: 100,
        workspace: true,
      }),
    )
    try {
      context.store().document.rename('First')
      context.store().document.rename('Second')
      await nextTick()
      await vi.advanceTimersByTimeAsync(100)
      expect(saveWorkspace).toHaveBeenCalledTimes(1)
      expect(saveWorkspace.mock.calls[0][0]).toBe(7)
      expect(context.store().document.getDocument().name).toBe('Second')
      const temporary = createSeedDocument()
      temporary.name = 'Temporary'
      context.store().document.beginTemporary(temporary)
      await nextTick()
      await vi.advanceTimersByTimeAsync(100)
      expect(saveWorkspace).toHaveBeenCalledTimes(1)
      context.store().document.finishTemporary(false)
      await nextTick()
      await vi.advanceTimersByTimeAsync(100)
      expect(saveWorkspace).toHaveBeenCalledTimes(1)
    } finally {
      context.dispose?.()
    }
  })
})

// @vitest-environment jsdom
import { expect, it } from 'vitest'

import { createEditorContext } from '@/designer/context/editor-context'

import { createSaasAppOptions } from '../saas'

it('keeps the built-in SaaS app isolated from local storage when workspace is disabled', async () => {
  const options = createSaasAppOptions({
    client: {
      api: {
        async getSession() {
          return { user: {} }
        },
      },
    },
    enabled: true,
    plugin: { exports: false, templates: false, workspace: false },
  })
  const errors = createEditorContext()
  try {
    if (!options.prepare) {
      throw new Error('Expected a SaaS app preparation hook')
    }
    const prepared = await options.prepare(errors.errors)
    expect(prepared.designerOptions?.storage).toBe(false)
    const storage = prepared.designerOptions?.preferenceStorage
    expect(storage).toBeDefined()
    storage?.set('locale', 'zh-CN')
    expect(storage?.get('locale')).toBe('zh-CN')
    expect(localStorage.getItem('locale')).toBeNull()
    prepared.dispose?.()
  } finally {
    errors.dispose?.()
  }
})

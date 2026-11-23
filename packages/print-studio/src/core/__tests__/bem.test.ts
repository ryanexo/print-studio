import { describe, expect, it } from 'vitest'

import { createBem, DEFAULT_CLASS_PREFIX } from '@/core/bem'

describe('BEM class names', () => {
  it('generates blocks, elements and modifiers with the configured prefix', () => {
    const bem = createBem('panel')
    const customBem = createBem('panel', 'ps2')

    expect(DEFAULT_CLASS_PREFIX).toBe('ps')
    expect(bem()).toBe('ps-panel')
    expect(bem('title')).toBe('ps-panel__title')
    expect(bem(undefined, 'active')).toBe('ps-panel--active')
    expect(customBem('title', 'active')).toBe('ps2-panel__title--active')
  })

  it.each(['', 'PS', '2ps', 'ps_', 'ps--custom', 'ps-'])(
    'rejects the invalid prefix %s',
    (prefix) => {
      expect(() => createBem('panel', prefix)).toThrow('classPrefix')
    },
  )
})

import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_LOCALE, i18n, trans } from '../runtime'

afterEach(() => {
  i18n.global.locale.value = DEFAULT_LOCALE
})

describe('shared translation runtime without a mounted app', () => {
  it('uses vue-i18n for interpolation, linked messages and escaped literals', () => {
    i18n.global.setLocaleMessage('en', {
      probe: {
        message: {
          base: 'Hello {name}',
          linked: '@:probe.message.base',
          list: 'Item {0}: {1}',
          literal: "{'@'}{'|'}{'{'}{name}{'}'}",
        },
      },
    })
    i18n.global.locale.value = 'en'

    expect(trans('probe.message.base', { name: 'Studio' })).toBe('Hello Studio')
    expect(trans('probe.message.linked', { name: 'Studio' })).toBe(
      'Hello Studio',
    )
    expect(trans('probe.message.literal', { name: 'Studio' })).toBe(
      '@|{Studio}',
    )
    expect(trans('probe.message.list', [123, 'Studio'])).toBe(
      'Item 123: Studio',
    )
    i18n.global.locale.value = DEFAULT_LOCALE
    expect(trans('core.documentModel.sampleOrderInfoContent')).toContain(
      '{{ data.date | date:yyyy-MM-dd }}',
    )
  })

  it('exports the same instance from the application entry', async () => {
    const app = await import('../index')
    expect(app.i18n).toBe(i18n)
    expect(app.trans).toBe(trans)
  })
})

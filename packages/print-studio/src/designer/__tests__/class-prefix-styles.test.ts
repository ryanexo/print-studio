// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import {
  mirrorDevelopmentStyles,
  prefixStyles,
} from '@/designer/frame/class-prefix-styles'

describe('class prefix styles', () => {
  it.each(['ps', 'ps2'])(
    'aligns project and TDesign selectors to %s',
    (prefix) => {
      const css =
        '.ps-panel__title,.ps-icon,.t-button,.t-is-active,.t-icon,.t-icon-close,button.t-button,.t-dialog.t-is-active{color:red}'
      expect(prefixStyles(css, prefix)).toBe(
        `.${prefix}-panel__title,.${prefix}-icon,.${prefix}-button,.${prefix}-is-active,.t-icon,.t-icon-close,button.${prefix}-button,.${prefix}-dialog.${prefix}-is-active{color:red}`,
      )
    },
  )

  it('mirrors development component styles and their updates', async () => {
    const source = document.createElement('style')
    source.dataset.viteDevId =
      'C:\\project\\print-studio\\src\\dialog.vue?vue&type=style'
    source.textContent = '.ps-dialog .t-button{color:red}'
    const unrelated = document.createElement('style')
    unrelated.dataset.viteDevId = '/other/src/app.vue?vue&type=style'
    unrelated.textContent = '.t-button{color:blue}'
    document.head.append(source, unrelated)

    const stop = mirrorDevelopmentStyles(document, 'ps2')
    const mirror = document.head.lastElementChild
    expect(mirror?.textContent).toBe('.ps2-dialog .ps2-button{color:red}')

    source.textContent = '.ps-dialog .t-button{color:green}'
    await Promise.resolve()
    expect(mirror?.textContent).toBe('.ps2-dialog .ps2-button{color:green}')

    stop()
    expect(mirror?.isConnected).toBe(false)
    source.remove()
    unrelated.remove()
  })
})

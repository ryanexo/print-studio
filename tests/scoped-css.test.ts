import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

import { scopeToPrintStudio } from '../scripts/print-studio-build/scoped-css-plugin'

describe('standalone stylesheet scope', () => {
  it('keeps document theme conditions while scoping their declarations', async () => {
    const result = await postcss([scopeToPrintStudio()]).process(
      ':root { color: red } :root[theme-mode="light"] { color: blue } :root:not([theme-mode="light"]) .t-button { color: green } .t-button { display: flex } html[theme-mode="dark"] .t-button { color: white } html[data-theme-transition="active"]::view-transition-old(root) { opacity: 1 }',
      { from: undefined },
    )
    expect(result.css).toContain('[data-print-studio] { color: red }')
    expect(result.css).toContain(
      ':root[theme-mode="light"] [data-print-studio] { color: blue }',
    )
    expect(result.css).toContain(
      ':root:not([theme-mode="light"]) [data-print-studio] .t-button { color: green }',
    )
    expect(result.css).toContain(
      '[data-print-studio] .t-button { display: flex }',
    )
    expect(result.css).toContain(
      'html[theme-mode="dark"] [data-print-studio] .t-button { color: white }',
    )
    expect(result.css).toContain(
      '[data-print-studio][data-theme-transition="active"]::view-transition-old(root) { opacity: 1 }',
    )
  })
})

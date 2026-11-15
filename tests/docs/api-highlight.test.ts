// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { highlightTs } from '../../docs/lib/.vitepress/components/display/api-highlight'

describe('API code highlighting', () => {
  it('preserves source text, newlines and HTML-sensitive characters', () => {
    const source =
      'function read<T>(): T {\n  // <script> & entity\n  return "<&>" as T\n}\n'
    const container = document.createElement('pre')
    container.innerHTML = highlightTs(source)

    expect(container.textContent).toBe(source)
    expect(container.querySelector('script')).toBeNull()
    expect(
      container.querySelector('.api-highlight__keyword')?.textContent,
    ).toBe('function')
  })
})

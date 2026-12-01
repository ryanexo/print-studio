// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest'

import { preventUnintendedDrag } from '../renderer/services/desktop-drag'

/** 发送可取消的拖拽事件并检查浏览器默认行为是否被阻止。 */
function dragFrom(target: Element): boolean {
  const event = new Event('dragstart', { bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

describe('desktop drag policy', () => {
  it('blocks ordinary links, images and selected text without blocking explicit or editable drag sources', () => {
    const root = document.createElement('div')
    root.innerHTML = `
      <a href="https://example.com"><span>Link</span></a>
      <img src="data:image/png;base64,AA==">
      <span data-selectable-text>Selected text</span>
      <div draggable="true"><span>Drag handle</span></div>
      <input value="Editable">
      <div contenteditable="true"><span>Editable content</span><span contenteditable="false"><a href="#">Read-only link</a></span></div>
      <div role="textbox"><a href="#">Not an editable control</a></div>
    `
    document.body.append(root)
    root.addEventListener('dragstart', preventUnintendedDrag, true)
    for (const selector of [
      'a span',
      'img',
      '[data-selectable-text]',
      '[contenteditable=false] a',
      '[role=textbox] a',
    ]) {
      const target = root.querySelector(selector)
      if (!target) {
        throw new Error(`Missing fixture: ${selector}`)
      }
      expect(dragFrom(target)).toBe(true)
    }
    for (const selector of [
      '[draggable] span',
      'input',
      '[contenteditable] span',
    ]) {
      const target = root.querySelector(selector)
      if (!target) {
        throw new Error(`Missing fixture: ${selector}`)
      }
      expect(dragFrom(target)).toBe(false)
    }
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    const onDrop = vi.fn()
    root.addEventListener('drop', onDrop)
    root.dispatchEvent(drop)
    expect(onDrop).toHaveBeenCalledOnce()
    expect(drop.defaultPrevented).toBe(false)
    root.remove()
  })
})

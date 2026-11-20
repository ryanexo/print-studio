import { afterEach, describe, expect, it } from 'vitest'

// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

import {
  isTutorialInteractionAllowed,
  TUTORIAL_GUARDED_EVENTS,
} from '../tutorials/interaction-guard'

registerBuiltinElements()

afterEach(() => document.body.replaceChildren())

function dispatch(element: HTMLElement, type: string): boolean {
  let allowed = false
  element.addEventListener(
    type,
    (event) => {
      allowed = isTutorialInteractionAllowed(event)
    },
    { once: true },
  )
  element.dispatchEvent(new Event(type, { bubbles: true, composed: true }))
  return allowed
}

describe('tutorial interaction guard', () => {
  it.each(TUTORIAL_GUARDED_EVENTS)(
    'blocks %s on all designer controls, including highlighted targets',
    (type) => {
      document.body.innerHTML = `
        <input class="highlighted" />
        <textarea></textarea>
        <div contenteditable="true"><span>Text</span></div>
        <button>Apply</button>
        <div data-page-surface="page"></div>
      `
      for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
        expect(dispatch(element, type)).toBe(false)
      }
    },
  )

  it.each(TUTORIAL_GUARDED_EVENTS)(
    'allows %s on tutorial controls and their attached select options',
    (type) => {
      document.body.innerHTML = `
        <div class="tutorial-guide__popup"><button><span>Previous</span></button></div>
        <div class="tutorial-guide__transport">
          <button>Pause</button>
          <div class="t-select-option"><span>Step 5</span></div>
        </div>
      `
      for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
        expect(dispatch(element, type)).toBe(true)
      }
    },
  )

  it('rejects events without a tutorial surface in their path', () => {
    expect(isTutorialInteractionAllowed(new Event('click'))).toBe(false)
  })
})

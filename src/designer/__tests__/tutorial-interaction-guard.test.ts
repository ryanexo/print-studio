// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import type { TutorialInteractionState } from '../tutorials/interaction-guard'
import type { TutorialOperation } from '../tutorials/types'

import { registerTextInput } from '../services/text-input'
import { isTutorialInteractionAllowed } from '../tutorials/interaction-guard'

function createOperation(
  action: TutorialOperation['action'],
): TutorialOperation {
  return {
    action,
    body: '',
    id: 'operation-0',
    target: { selector: '' },
    title: '',
  }
}

function createScene(action: TutorialOperation['action']) {
  document.body.innerHTML = `
    <div id="dialog">
      <input id="name" />
      <textarea id="notes"></textarea>
      <button id="save"></button>
      <button id="close"></button>
      <div id="header"></div>
    </div>
    <div class="tutorial-guide__transport"><button id="pause"></button></div>
    <div class="t-guide__popup"><button id="demonstrate"></button></div>
  `
  const element = (id: string) => document.getElementById(id) as HTMLElement
  const state = (
    targetId: string,
    overrides: Partial<TutorialInteractionState> = {},
  ): TutorialInteractionState => {
    return {
      executing: false,
      operation: createOperation(action),
      target: element(targetId),
      ...overrides,
    }
  }

  return { element, state }
}

function dispatch(
  node: HTMLElement,
  event: Event,
  state: TutorialInteractionState,
): boolean {
  Object.defineProperty(event, 'target', { value: node })

  return isTutorialInteractionAllowed(event, state)
}

describe('tutorial interaction guard', () => {
  it.each([false, true])(
    'honors the rich text multiline capability (%s) even when typing beside a chip',
    (multiline) => {
      const { element, state } = createScene('input')
      const editor = element('header')
      editor.setAttribute('role', 'textbox')
      editor.innerHTML = '<span contenteditable="false">Page</span>'
      const stop = registerTextInput({
        editable: () => true,
        element: editor,
        multiline: () => multiline,
        read: () => '{{ $document.pageNumber }}',
        write() {},
      })
      const child = editor.firstElementChild as HTMLElement
      const current = state('header')
      try {
        expect(
          dispatch(
            child,
            new KeyboardEvent('keydown', { key: 'Enter' }),
            current,
          ),
        ).toBe(multiline)
        expect(
          dispatch(
            child,
            new KeyboardEvent('keydown', { key: 'Tab' }),
            current,
          ),
        ).toBe(false)
        expect(dispatch(child, new InputEvent('beforeinput'), current)).toBe(
          true,
        )
      } finally {
        stop()
      }
    },
  )

  it('allows only the highlighted control for click operations', () => {
    const { element, state } = createScene('click')
    const current = state('close')

    expect(dispatch(element('close'), new MouseEvent('click'), current)).toBe(
      true,
    )
    expect(
      dispatch(element('close'), new MouseEvent('mousedown'), current),
    ).toBe(true)
    expect(dispatch(element('save'), new MouseEvent('click'), current)).toBe(
      false,
    )
    expect(
      dispatch(element('header'), new MouseEvent('mousedown'), current),
    ).toBe(false)
    expect(
      dispatch(
        element('name'),
        new KeyboardEvent('keydown', { key: 'a' }),
        current,
      ),
    ).toBe(false)
    expect(
      dispatch(
        element('close'),
        new KeyboardEvent('keydown', { key: 'Enter' }),
        current,
      ),
    ).toBe(false)
    expect(
      dispatch(element('close'), new MouseEvent('dblclick'), current),
    ).toBe(false)
    expect(
      dispatch(element('close'), new MouseEvent('contextmenu'), current),
    ).toBe(false)
    expect(
      dispatch(
        element('close'),
        new MouseEvent('mousedown', { button: 2 }),
        current,
      ),
    ).toBe(false)
  })

  it('allows typing only inside the highlighted input and blocks navigation keys', () => {
    const { element, state } = createScene('input')
    const current = state('name')

    expect(
      dispatch(
        element('name'),
        new KeyboardEvent('keydown', { key: 'a' }),
        current,
      ),
    ).toBe(true)
    expect(
      dispatch(element('name'), new MouseEvent('mousedown'), current),
    ).toBe(true)
    expect(
      dispatch(
        element('name'),
        new KeyboardEvent('keydown', { key: 'Escape' }),
        current,
      ),
    ).toBe(false)
    expect(
      dispatch(
        element('name'),
        new KeyboardEvent('keydown', { key: 'Enter' }),
        current,
      ),
    ).toBe(false)
    expect(
      dispatch(
        element('notes'),
        new KeyboardEvent('keydown', { key: 'a' }),
        current,
      ),
    ).toBe(false)
    expect(dispatch(element('save'), new MouseEvent('click'), current)).toBe(
      false,
    )

    const multiline = state('notes')
    expect(
      dispatch(
        element('notes'),
        new KeyboardEvent('keydown', { key: 'Enter' }),
        multiline,
      ),
    ).toBe(true)
  })

  it('allows only the context menu gesture for contextmenu operations', () => {
    const { element, state } = createScene('contextmenu')
    const current = state('save')

    expect(
      dispatch(element('save'), new MouseEvent('contextmenu'), current),
    ).toBe(true)
    expect(
      dispatch(
        element('save'),
        new MouseEvent('mousedown', { button: 2 }),
        current,
      ),
    ).toBe(true)
    expect(dispatch(element('save'), new MouseEvent('click'), current)).toBe(
      false,
    )
    expect(
      dispatch(
        element('save'),
        new MouseEvent('mousedown', { button: 0 }),
        current,
      ),
    ).toBe(false)
    expect(
      dispatch(element('close'), new MouseEvent('contextmenu'), current),
    ).toBe(false)
  })

  it('blocks everything except the tutorial surface for demonstrated operations', () => {
    for (const action of ['command', 'draw', 'inspect'] as const) {
      const { element, state } = createScene(action)
      const current = state('save')

      expect(dispatch(element('save'), new MouseEvent('click'), current)).toBe(
        false,
      )
      expect(dispatch(element('pause'), new MouseEvent('click'), current)).toBe(
        true,
      )
      expect(
        dispatch(element('demonstrate'), new MouseEvent('click'), current),
      ).toBe(true)
    }
  })

  it('blocks real input on the target while a demonstration is running', () => {
    const { element, state } = createScene('click')
    const current = state('close', { executing: true })

    expect(dispatch(element('close'), new MouseEvent('click'), current)).toBe(
      false,
    )
    expect(dispatch(element('pause'), new MouseEvent('click'), current)).toBe(
      true,
    )
    expect(
      dispatch(element('demonstrate'), new MouseEvent('click'), current),
    ).toBe(true)
  })

  it('blocks everything outside the tutorial surface when no target is resolved', () => {
    const { element, state } = createScene('click')
    const current = state('close', { target: undefined })

    expect(dispatch(element('close'), new MouseEvent('click'), current)).toBe(
      false,
    )
  })
})

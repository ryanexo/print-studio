import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { mmToPx } from '../../core/units'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { installBuiltinCommands } from '../commands/builtins'
import { useCommandShortcuts } from '../commands/use-command-shortcuts'
import { getEditorContext } from '../context/editor-context'

registerBuiltinElements()

const ctx = getEditorContext()
const disposers: (() => void)[] = []
let pinia: ReturnType<typeof createPinia>

beforeEach(async () => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(
    defineComponent({
      setup() {
        useCommandShortcuts(ctx)
        return () => h('div')
      },
    }),
  )
  disposers.push(() => wrapper.unmount())
  await nextTick()
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  for (const id of ctx.commands.ids()) {
    ctx.commands.unregister(id)
  }
  document.body.replaceChildren()
  disposePinia(pinia)
  vi.restoreAllMocks()
})

function dispatchKey(
  key: string,
  code: string,
  options: KeyboardEventInit = {},
  target: EventTarget = window,
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    code,
    key,
    ...options,
  })
  target.dispatchEvent(event)
  return event
}

function releaseKeys(): void {
  window.dispatchEvent(new Event('blur'))
}

function register(
  shortcut: string | string[],
  id = 'test.shortcut',
  preventDefault = true,
) {
  const run = vi.fn()
  ctx.commands.register({ id, preventDefault, run, shortcut, title: id })
  return run
}

describe('command shortcuts', () => {
  it.each([0.05, 0.5, 1, 2, 8])(
    'keeps arrow movement visually precise at zoom %s',
    async (zoom) => {
      const store = ctx.store()
      const node = store.element.add('rect')
      if (!node) {
        throw new Error('Missing test element')
      }
      store.selection.set([node.id])
      store.view.setZoom(zoom)
      disposers.push(installBuiltinCommands(ctx))
      await nextTick()

      for (const shiftKey of [false, true]) {
        for (const [key, axis, direction] of [
          ['ArrowUp', 'y', -1],
          ['ArrowDown', 'y', 1],
          ['ArrowLeft', 'x', -1],
          ['ArrowRight', 'x', 1],
        ] as const) {
          releaseKeys()
          const before = node[axis]
          const event = dispatchKey(key, key, { shiftKey })
          const pixels = mmToPx(node[axis] - before, zoom)
          expect(event.defaultPrevented).toBe(true)
          // Geometry stores millimeters rounded to two decimal places.
          expect(
            Math.abs(pixels - direction * (shiftKey ? 5 : 1)),
          ).toBeLessThan(0.16)
        }
      }
    },
  )

  it('keeps canvas zoom unchanged when undo is triggered by Ctrl+Z', async () => {
    const store = ctx.store()
    store.view.setZoom(1.75)
    const node = store.element.add('rect')
    if (!node) {
      throw new Error('Missing test element')
    }

    disposers.push(installBuiltinCommands(ctx))
    await nextTick()

    const event = dispatchKey('z', 'KeyZ', { ctrlKey: true })

    expect(event.defaultPrevented).toBe(true)
    expect(store.element.get(node.id)).toBeUndefined()
    expect(store.view.zoom).toBe(1.75)
  })

  it('preserves explicit millimeter nudges regardless of zoom', async () => {
    const store = ctx.store()
    const node = store.element.add('rect')
    if (!node) {
      throw new Error('Missing test element')
    }
    store.selection.set([node.id])
    store.view.setZoom(8)
    disposers.push(installBuiltinCommands(ctx))
    const before = { x: node.x, y: node.y }

    await ctx.commands.execute('element.nudge', 2, -3)

    expect(node.x).toBeCloseTo(before.x + 2)
    expect(node.y).toBeCloseTo(before.y - 3)
  })

  it('blocks designer shortcuts during tutorial playback and restores them after exit', () => {
    const run = register('r')
    const tutorial = ctx.store().tutorial
    tutorial.open()
    tutorial.start('delivery')
    dispatchKey('r', 'KeyR')
    dispatchKey(' ', 'Space')
    expect(run).not.toHaveBeenCalled()
    expect(ctx.store().view.spacePanning).toBe(false)
    tutorial.finish(false)
    releaseKeys()
    dispatchKey('r', 'KeyR')
    expect(run).toHaveBeenCalledOnce()
  })

  it('supports dynamic registration, replacement, removal and first-registered priority', () => {
    const first = register('r', 'test.z')
    const second = register('r', 'test.a')
    const event = dispatchKey('r', 'KeyR')
    expect(first).toHaveBeenCalledWith(ctx, event)
    expect(second).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)

    releaseKeys()
    const replacement = register('t', 'test.z', false)
    dispatchKey('r', 'KeyR')
    expect(second).toHaveBeenCalledOnce()
    releaseKeys()
    expect(dispatchKey('t', 'KeyT').defaultPrevented).toBe(false)
    expect(replacement).toHaveBeenCalledOnce()
    ctx.commands.unregister('test.z')
    releaseKeys()
    dispatchKey('t', 'KeyT')
    expect(replacement).toHaveBeenCalledOnce()
  })

  it.each(['Control', 'Meta'])(
    'supports %s and rejects extra modifiers and unrelated keys',
    (modifier) => {
      const run = register(['Ctrl+Z', 'Ctrl+Y'])
      const options = {
        ctrlKey: modifier === 'Control',
        metaKey: modifier === 'Meta',
      }
      dispatchKey(modifier, `${modifier}Left`, options)
      dispatchKey('z', 'KeyZ', options)
      expect(run).toHaveBeenCalledOnce()
      dispatchKey('t', 'KeyT', options)
      expect(run).toHaveBeenCalledOnce()
      releaseKeys()
      dispatchKey(modifier, `${modifier}Left`, options)
      dispatchKey('Shift', 'ShiftLeft', { ...options, shiftKey: true })
      dispatchKey('Z', 'KeyZ', { ...options, shiftKey: true })
      expect(run).toHaveBeenCalledOnce()
      releaseKeys()
      dispatchKey('z', 'KeyZ')
      expect(run).toHaveBeenCalledOnce()
    },
  )

  it('preserves Shift variants, key repeat and the original command event', () => {
    const move = register(['ArrowUp', 'Shift+ArrowUp'])
    const base = dispatchKey('ArrowUp', 'ArrowUp')
    const repeat = dispatchKey('ArrowUp', 'ArrowUp', { repeat: true })
    expect(move).toHaveBeenNthCalledWith(1, ctx, base)
    expect(move).toHaveBeenNthCalledWith(2, ctx, repeat)
    releaseKeys()
    dispatchKey('Shift', 'ShiftLeft', { shiftKey: true })
    const shifted = dispatchKey('ArrowUp', 'ArrowUp', { shiftKey: true })
    expect(move).toHaveBeenNthCalledWith(3, ctx, shifted)
  })

  it.each([
    ['Ctrl+=', '=', 'Equal'],
    ['Ctrl+-', '-', 'Minus'],
    ['Ctrl+Alt+;', ';', 'Semicolon'],
    ['Esc', 'Escape', 'Escape'],
    ['Del', 'Delete', 'Delete'],
  ])('supports punctuation and aliases: %s', (shortcut, key, code) => {
    const run = register(shortcut)
    const options = {
      altKey: shortcut.includes('Alt'),
      ctrlKey: shortcut.includes('Ctrl'),
    }
    if (options.ctrlKey) {
      dispatchKey('Control', 'ControlLeft', options)
    }
    if (options.altKey) {
      dispatchKey('Alt', 'AltLeft', options)
    }
    dispatchKey(key, code, options)
    expect(run).toHaveBeenCalledOnce()
  })

  it.each(['input', 'textarea', 'select', 'contenteditable'])(
    'ignores %s targets',
    (tag) => {
      const run = register('r')
      const target = document.createElement(
        tag === 'contenteditable' ? 'div' : tag,
      )
      if (tag === 'contenteditable') {
        target.contentEditable = 'true'
        target.setAttribute('contenteditable', 'true')
        target.append(document.createElement('span'))
      }
      document.body.append(target)
      dispatchKey('r', 'KeyR', {}, target.firstChild ?? target)
      dispatchKey(' ', 'Space', {}, target)
      expect(run).not.toHaveBeenCalled()
      expect(ctx.store().view.spacePanning).toBe(false)
    },
  )

  it('ignores prevented, composing and visible-dialog events', () => {
    const run = register('r')
    window.addEventListener('keydown', (event) => event.preventDefault(), {
      capture: true,
      once: true,
    })
    dispatchKey('r', 'KeyR')
    releaseKeys()
    dispatchKey('r', 'KeyR', { isComposing: true })
    releaseKeys()
    const dialog = document.createElement('div')
    dialog.dataset.dialogHost = ''
    vi.spyOn(dialog, 'getClientRects').mockReturnValue(
      Object.assign([new DOMRect()], { item: () => null }),
    )
    document.body.append(dialog)
    dispatchKey('r', 'KeyR')
    dispatchKey(' ', 'Space')
    expect(run).not.toHaveBeenCalled()
    expect(ctx.store().view.spacePanning).toBe(false)
  })

  it('releases space panning on keyup, blur and disposal', () => {
    expect(dispatchKey(' ', 'Space').defaultPrevented).toBe(true)
    expect(ctx.store().view.spacePanning).toBe(true)
    window.dispatchEvent(
      new KeyboardEvent('keyup', { code: 'Space', key: ' ' }),
    )
    expect(ctx.store().view.spacePanning).toBe(false)
    dispatchKey(' ', 'Space')
    releaseKeys()
    expect(ctx.store().view.spacePanning).toBe(false)
    dispatchKey(' ', 'Space')
    disposers.pop()?.()
    expect(ctx.store().view.spacePanning).toBe(false)
    const run = register('r')
    dispatchKey('r', 'KeyR')
    expect(run).not.toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import {
  getTextInput,
  registerTextInput,
  resolveTextInput,
} from '../services/text-input'

registerBuiltinElements()

describe('text input controls', () => {
  it.each(['input', 'textarea'])('adapts native %s controls', (tag) => {
    const element = document.createElement(tag) as
      HTMLInputElement | HTMLTextAreaElement
    const container = document.createElement('div')
    container.append(element)
    const control = resolveTextInput(container)
    expect(control?.element).toBe(element)
    expect(control?.multiline()).toBe(tag === 'textarea')
    expect(control?.editable()).toBe(true)
    control?.write('Updated')
    expect(control?.read()).toBe('Updated')
    element.readOnly = true
    expect(control?.editable()).toBe(false)
    element.readOnly = false
    element.disabled = true
    expect(control?.editable()).toBe(false)
  })

  it('uses registered capabilities and does not remove a replacement on cleanup', () => {
    const element = document.createElement('div')
    const original = {
      editable: () => true,
      element,
      multiline: () => true,
      read: () => 'Expression',
      write() {},
    }
    const stopOriginal = registerTextInput(original)
    expect(getTextInput(element)).toBe(original)
    const replacement = { ...original, read: () => 'Replacement' }
    const stopReplacement = registerTextInput(replacement)
    stopOriginal()
    expect(resolveTextInput(element)).toBe(replacement)
    stopReplacement()
    expect(resolveTextInput(element)).toBeUndefined()
  })
})

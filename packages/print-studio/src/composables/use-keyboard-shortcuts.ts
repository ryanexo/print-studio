import type { MaybeRefOrGetter } from 'vue'

import { DefaultMagicKeysAliasMap, useMagicKeys } from '@vueuse/core'
import { shallowRef, toValue, watchEffect } from 'vue'

export interface KeyboardShortcut {
  exact?: boolean
  preventDefault?: boolean
  run: (event: KeyboardEvent) => void
  shortcut: string | string[]
}

interface KeyboardShortcutOptions {
  enabled?: MaybeRefOrGetter<boolean>
  filter?: (event: KeyboardEvent) => boolean
  isolate?: boolean
  onTextInput?: (event: KeyboardEvent) => void
  target?: MaybeRefOrGetter<EventTarget | null | undefined>
}

const aliases: Record<string, string> = {
  ...DefaultMagicKeysAliasMap,
  '+': 'equal',
  '-': 'minus',
  '=': 'equal',
  del: 'delete',
  esc: 'escape',
  plus: 'equal',
}

export function useKeyboardShortcuts(
  shortcuts: MaybeRefOrGetter<KeyboardShortcut[]>,
  options: KeyboardShortcutOptions = {},
) {
  const inactiveTarget = new EventTarget()
  const keys = useMagicKeys({
    aliasMap: aliases,
    onEventFired: onKeyEvent,
    passive: false,
    target: options.target
      ? () => toValue(options.target) ?? inactiveTarget
      : undefined,
  })
  const bindings = shallowRef<ReturnType<typeof createBindings>>([])

  function createBindings() {
    return toValue(shortcuts).flatMap((binding) => {
      return [binding.shortcut].flat().map((shortcut) => {
        const parts = shortcut
          .toLowerCase()
          .split('+')
          .map((part) => part.trim())
        const modifiers = parts
          .slice(0, -1)
          .map((part) => aliases[part] ?? part)
        const primary = parts.at(-1) ?? ''
        const trigger = aliases[primary] ?? primary
        return {
          alt: modifiers.includes('alt'),
          binding,
          mod: modifiers.some((part) =>
            ['control', 'meta', 'mod'].includes(part),
          ),
          pressed: keys[trigger],
          shift: modifiers.includes('shift'),
          trigger,
        }
      })
    })
  }

  function onKeyEvent(event: KeyboardEvent): void {
    if (event.type !== 'keydown' || !toValue(options.enabled ?? true)) {
      return
    }
    if (options.isolate) {
      event.stopPropagation()
    }
    if (
      event.defaultPrevented ||
      event.isComposing ||
      (options.filter && !options.filter(event))
    ) {
      return
    }

    const eventKeys = [event.key, event.code].map((key) => {
      const lowered = key.toLowerCase()
      return aliases[lowered] ?? lowered
    })
    const match = bindings.value.find((candidate) => {
      return (
        eventKeys.includes(candidate.trigger) &&
        candidate.pressed.value &&
        (candidate.binding.exact === false ||
          (candidate.mod === (event.ctrlKey || event.metaKey) &&
            candidate.shift === event.shiftKey &&
            candidate.alt === event.altKey))
      )
    })
    if (!match) {
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key.length === 1 &&
        options.onTextInput
      ) {
        event.preventDefault()
        options.onTextInput(event)
      }
      return
    }

    if (match.binding.preventDefault !== false) {
      event.preventDefault()
    }
    match.binding.run(event)
  }

  watchEffect(
    () => {
      bindings.value = createBindings()
    },
    { flush: 'sync' },
  )

  return keys
}

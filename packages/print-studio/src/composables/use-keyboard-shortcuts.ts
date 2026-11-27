import type { MaybeRefOrGetter } from 'vue'

import { DefaultMagicKeysAliasMap, useMagicKeys } from '@vueuse/core'
import { shallowRef, toValue, watchEffect } from 'vue'

/** 单条快捷方式声明：按键组合与命中时执行的回调。 */
export interface KeyboardShortcut {
  /** 是否精确匹配修饰键；缺省为 `true`，传 `false` 时忽略修饰键状态。 */
  exact?: boolean
  /** 是否阻止按键默认行为；缺省为 `true`。 */
  preventDefault?: boolean
  /** 按键命中时执行的回调。 */
  run: (event: KeyboardEvent) => void
  /** 按键组合，如 `'Ctrl+S'`、`'Escape'`；数组表示同一回调绑定多个组合。 */
  shortcut: string | string[]
}

/** {@link useKeyboardShortcuts} 的选项。 */
interface KeyboardShortcutOptions {
  /** 是否启用快捷方式；缺省为 `true`。 */
  enabled?: MaybeRefOrGetter<boolean>
  /** 事件过滤器，返回 `false` 时忽略该按键事件。 */
  filter?: (event: KeyboardEvent) => boolean
  /** 是否阻止按键事件冒泡到外层。 */
  isolate?: boolean
  /** 未命中任何快捷方式的单字符按键回调，触发前会阻止默认输入行为。 */
  onTextInput?: (event: KeyboardEvent) => void
  /** 按键监听目标；缺省监听 `window`。 */
  target?: MaybeRefOrGetter<EventTarget | null | undefined>
}

/** 按键别名表：在 vueuse 默认别名上补充 `'+'`、`'esc'` 等常见写法。 */
const aliases: Record<string, string> = {
  ...DefaultMagicKeysAliasMap,
  '+': 'equal',
  '-': 'minus',
  '=': 'equal',
  del: 'delete',
  esc: 'escape',
  plus: 'equal',
}

/**
 * 声明局部作用域的键盘快捷方式：按键组合命中时执行回调。
 *
 * 组件局部键盘交互（菜单、对话框、面板等）由此声明；全局命令快捷键由
 * `useCommandShortcuts` 基于同一机制适配。
 *
 * @param shortcuts - 快捷方式声明，支持响应式更新。
 * @param options - 监听目标、启用条件等选项。
 * @returns 按键按下状态的响应式对象（vueuse `useMagicKeys` 结果）。
 *
 * @example
 * ```ts
 * useKeyboardShortcuts([{ run: closeMenu, shortcut: 'Escape' }], {
 *   target: root,
 * })
 * ```
 */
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

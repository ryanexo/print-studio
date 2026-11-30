import { computed, onScopeDispose, watch } from 'vue'

import type { KeyboardShortcut } from '../../composables/use-keyboard-shortcuts'
import type { EditorContext } from '../context/editor-context'

import { useKeyboardShortcuts } from '../../composables/use-keyboard-shortcuts'

/**
 * 全局命令快捷键适配：把命令注册表中声明 `shortcut` 的命令接入键盘监听，
 * 触发时以键盘事件为实参经 `ctx.commands.dispatch` 分发（异常自动汇入错误收集）。
 * 同时承载空格平移：按住 Space 进入画布平移，松开或作用域销毁时退出。
 *
 * 分发守卫：教程进行中、事件目标在编辑器根之外、输入类控件或可编辑区域聚焦、
 * 对话框打开时拦截按键。
 *
 * @example
 * ```ts
 * // 设计器外壳组件 setup 内
 * useCommandShortcuts(ctx)
 * ```
 */
export function useCommandShortcuts(ctx: EditorContext): void {
  const store = ctx.store()
  const shortcuts = computed<KeyboardShortcut[]>(() => {
    return [
      {
        exact: false,
        run: () => store.view.setSpacePanning(true),
        shortcut: 'Space',
      },
      ...ctx.commands.list().map((command) => {
        return {
          preventDefault: command.preventDefault,
          run: (event: KeyboardEvent) => {
            void ctx.commands.dispatch(command.id, event)
          },
          shortcut: command.shortcut ?? [],
        }
      }),
    ]
  })
  const { space } = useKeyboardShortcuts(shortcuts, { filter: canDispatch })

  /** 判断键盘事件是否可分发：教程运行中、目标在编辑器根之外、输入控件聚焦或对话框打开时拦截。 */
  function canDispatch(event: KeyboardEvent): boolean {
    if (store.tutorial.phase === 'running') {
      return false
    }

    const target = event.target
    const root = ctx.root?.()
    if (root && (!(target instanceof Node) || !root.contains(target))) {
      return false
    }
    return !(
      (target instanceof HTMLElement &&
        (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) ||
          target.isContentEditable ||
          target.closest('[contenteditable]:not([contenteditable="false"])') !==
            null)) ||
      Array.from(
        (root ?? document).querySelectorAll<HTMLElement>('[data-dialog-host]'),
      ).some((dialog) => dialog.getClientRects().length > 0)
    )
  }

  watch(
    space,
    (pressed) => {
      if (!pressed) {
        store.view.setSpacePanning(false)
      }
    },
    { flush: 'sync' },
  )

  onScopeDispose(() => store.view.setSpacePanning(false))
}

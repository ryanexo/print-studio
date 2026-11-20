import { computed, onScopeDispose, watch } from 'vue'

import type { KeyboardShortcut } from '@/composables/use-keyboard-shortcuts'
import type { EditorContext } from '@/designer/context/editor-context'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'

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
        (root ?? document).querySelectorAll<HTMLElement>('.base-dialog-host'),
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

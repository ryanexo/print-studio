import { cloneDeep } from 'es-toolkit'

import type { EditorContext } from '../context/editor-context'
import type { UiRestoreState } from '../stores/types'

import { commandMenuItems } from '../commands/menu-adapter'

type SceneAction = (ctx: EditorContext) => void

export function createTutorialScene() {
  const actions: SceneAction[] = []
  let ui: UiRestoreState = {}
  let menu: undefined | { args: string[]; ids: string[] }

  function remember(action: SceneAction): void {
    actions.push(action)
  }

  function updateUi(patch: Partial<UiRestoreState>): void {
    ui = { ...ui, ...patch }
    menu = undefined
  }

  function closeUi(): void {
    ui = {}
    menu = undefined
  }

  function openContextMenu(ids: string[], args: string[] = []): void {
    menu = { args, ids }
  }

  function capture(): SceneAction {
    const previous = [...actions]
    const state = cloneDeep(ui)
    const contextMenu = cloneDeep(menu)
    return (ctx) => {
      const store = ctx.store()
      for (const action of previous) {
        action(ctx)
      }
      store.ui.closeContextMenu()
      const restored = cloneDeep(state)
      if (restored.dialog) {
        const dialog = restored.dialog
        const pageId =
          dialog.pageId === '$active' ? store.scope.active.id : dialog.pageId
        store.ui.openDialog(
          dialog.name,
          pageId,
          dialog.groupId,
          dialog.guideId,
          {
            ...dialog,
            pageId,
          },
        )
      } else {
        store.ui.closeDialog()
      }
      store.ui.restoreState(restored)
      if (contextMenu) {
        store.ui.openContextMenu(
          300,
          160,
          commandMenuItems(
            ctx.commands,
            contextMenu.ids.map((id) => {
              return { args: contextMenu.args, id }
            }),
            (id, ...args) => {
              void ctx.commands.dispatch(id, ...args)
            },
          ),
        )
      }
      store.history.reset()
    }
  }

  return { capture, closeUi, openContextMenu, remember, updateUi }
}

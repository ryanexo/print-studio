import { cloneDeep } from 'es-toolkit'

import type { AlignMode } from '../stores/types'
import type { EntityReference, FacadeAccess } from './entities'

import { entityId } from './entities'

export function createEditingFacade(access: FacadeAccess) {
  return {
    edit: {
      align: (mode: AlignMode) =>
        access.run('edit.align', () => access.store().element.align(mode)),
      copy: () =>
        access.run('edit.copy', () => access.store().clipboard.copy()),
      cut: () => access.run('edit.cut', () => access.store().clipboard.cut()),
      delete: () =>
        access.run('edit.delete', () =>
          access.store().element.removeSelected(),
        ),
      distribute: (axis: 'h' | 'v') =>
        access.run('edit.distribute', () =>
          access.store().element.distribute(axis),
        ),
      duplicate: () =>
        access.run('edit.duplicate', () => {
          const store = access.store()
          store.element.duplicate([...store.selection.ids])
        }),
      nudge: (dx: number, dy: number) =>
        access.run('edit.nudge', () => access.store().element.nudge(dx, dy)),
      paste: () =>
        access.run('edit.paste', () => access.store().clipboard.paste()),
      reorder: (offset: number) =>
        access.run('edit.reorder', () =>
          access.store().element.reorder(offset),
        ),
      sendTo: (edge: 'back' | 'front') =>
        access.run('edit.sendTo', () => access.store().element.sendTo(edge)),
    },
    selection: {
      all: () =>
        access.run('selection.all', () => access.store().selection.all()),
      clear: () =>
        access.run('selection.clear', () => access.store().selection.clear()),
      get ids() {
        return [...access.store().selection.ids]
      },
      get nodes() {
        return cloneDeep(access.store().selection.nodes)
      },
      set: (references: EntityReference[]) =>
        access.run('selection.set', () =>
          access.store().selection.set(references.map(entityId)),
        ),
    },
  }
}

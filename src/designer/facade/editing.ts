import { cloneDeep } from 'es-toolkit'

import type { AlignMode } from '@/core/events'

import type { EntityReference, FacadeAccess } from './entities'

import { entityId } from './entities'

export function createEditingFacade(access: FacadeAccess) {
  return {
    edit: {
      align: (mode: AlignMode) => access.command('element.align', mode),
      copy: () => access.command('edit.copy'),
      cut: () => access.command('edit.cut'),
      delete: () => access.command('edit.delete'),
      distribute: (axis: 'h' | 'v') =>
        access.command('element.distribute', axis),
      duplicate: () => access.command('edit.duplicate'),
      nudge: (dx: number, dy: number) =>
        access.command('element.nudge', dx, dy),
      paste: () => access.command('edit.paste'),
      reorder: (offset: number) => access.command('element.reorder', offset),
      sendTo: (edge: 'back' | 'front') =>
        access.command('element.sendTo', edge),
    },
    selection: {
      all: () => access.command('edit.selectAll'),
      clear: () => access.command('selection.clear'),
      get ids() {
        return [...access.store().selection.ids]
      },
      get nodes() {
        return cloneDeep(access.store().selection.nodes)
      },
      set: (references: EntityReference[]) =>
        access.command('selection.set', references.map(entityId)),
    },
  }
}

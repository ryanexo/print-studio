import { cloneDeep } from 'es-toolkit'

import type {
  AlignMode,
  AlignOptions,
  DistributeSpacingOptions,
  SpacingDirection,
} from '@/core/align'
import type { PastePosition } from '@/designer-types'

import type { EntityReference, FacadeAccess } from './entities'

import { entityId } from './entities'

export function createEditingFacade(access: FacadeAccess) {
  return {
    edit: {
      align: (mode: AlignMode, options?: AlignOptions) =>
        access.command('element.align', mode, options),
      copy: () => access.command('edit.copy'),
      cut: () => access.command('edit.cut'),
      delete: () => access.command('edit.delete'),
      /** 按指定边缘或中心点分布对象。 */
      distribute: (mode: AlignMode, options?: AlignOptions) =>
        access.command('element.distribute', mode, options),
      distributeSpacing: (
        direction: SpacingDirection,
        options?: DistributeSpacingOptions,
      ) => access.command('element.distributeSpacing', direction, options),
      duplicate: () => access.command('edit.duplicate'),
      nudge: (dx: number, dy: number) =>
        access.command('element.nudge', dx, dy),
      paste: (position?: PastePosition) =>
        position === undefined
          ? access.command('edit.paste')
          : access.command('edit.paste', position),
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

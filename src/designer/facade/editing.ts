import { cloneDeep } from 'es-toolkit'

import type {
  AlignMode,
  AlignOptions,
  DistributeSpacingOptions,
  SpacingDirection,
} from '@/core/align'

import type { EntityReference, FacadeAccess } from './entities'

import { entityId } from './entities'

const LEGACY_DISTRIBUTE_MODES: Partial<Record<string, AlignMode>> = {
  h: 'hcenter',
  v: 'vcenter',
}

export function createEditingFacade(access: FacadeAccess) {
  return {
    edit: {
      align: (mode: AlignMode, options?: AlignOptions) =>
        access.command('element.align', mode, options),
      copy: () => access.command('edit.copy'),
      cut: () => access.command('edit.cut'),
      delete: () => access.command('edit.delete'),
      /** 分布对象；'h' / 'v' 为旧版按中心点分布的简写 */
      distribute: (mode: 'h' | 'v' | AlignMode, options?: AlignOptions) => {
        const resolved = LEGACY_DISTRIBUTE_MODES[mode] ?? mode
        return access.command('element.distribute', resolved, options)
      },
      distributeSpacing: (
        direction: SpacingDirection,
        options?: DistributeSpacingOptions,
      ) => access.command('element.distributeSpacing', direction, options),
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

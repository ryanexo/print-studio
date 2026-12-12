import { cloneDeep } from 'es-toolkit'

import type {
  AlignMode,
  AlignOptions,
  DistributeSpacingOptions,
  SpacingDirection,
} from '../../core/align'
import type { PastePosition } from '../../designer-types'
import type { EntityReference, FacadeAccess } from './entities'

import { entityId } from './entities'

/**
 * 创建编辑操作与选区门面：对应 `Designer` 的 `edit` 与 `selection` 域。
 * `edit` 面向当前选中元素执行对齐、分布、复制粘贴与图层调整；
 * `selection` 提供选中元素的读取与设置。
 *
 * @param access - 门面访问层。
 */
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
      get bounds() {
        return cloneDeep(access.store().selection.bounds)
      },
      clear: () => access.command('selection.clear'),
      get ids() {
        return [...access.store().selection.ids]
      },
      get keyId() {
        return access.store().selection.keyId
      },
      get nodes() {
        return cloneDeep(access.store().selection.nodes)
      },
      get primary() {
        return cloneDeep(access.store().selection.primary)
      },
      get selectedGuideId() {
        return access.store().selection.selectedGuide?.guide.id ?? null
      },
      selectGuide: (reference?: EntityReference) =>
        access.command(
          'selection.selectGuide',
          reference === undefined ? null : entityId(reference),
        ),
      set: (references: EntityReference[]) =>
        access.command('selection.set', references.map(entityId)),
      setKey: (reference?: EntityReference) =>
        access.command(
          'selection.setKey',
          reference === undefined ? null : entityId(reference),
        ),
      setTargets: (ids: string[]) =>
        access.command('selection.setTargets', ids),
      get targetIds() {
        return [...access.store().selection.targetIds]
      },
    },
  }
}

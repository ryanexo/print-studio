import { cloneDeep } from 'es-toolkit'

import type { Guide } from '../../core/types'
import type { Designer } from '../../designer-types'
import type { EntityReference, FacadeAccess } from './entities'

import { entityId } from './entities'

/** 组装画布视图、参考线和渲染任务控制。 */
export function createViewFacade(
  access: FacadeAccess,
): Pick<Designer, 'guide' | 'rendering' | 'view'> {
  return {
    guide: {
      add(
        page: EntityReference,
        orientation: Guide['orientation'],
        position: number,
        options?: { transient?: boolean },
      ) {
        return cloneDeep(
          access.command<Guide | null>(
            'guide.create',
            entityId(page),
            orientation,
            position,
            options,
          ) ?? undefined,
        )
      },
      clear(page?: EntityReference) {
        access.command(
          'guide.clear',
          page === undefined ? undefined : entityId(page),
        )
      },
      get(page: EntityReference, guide: EntityReference) {
        return cloneDeep(
          access.store().guide.get(entityId(page), entityId(guide)),
        )
      },
      list(page: EntityReference) {
        return cloneDeep(access.store().guide.getByPage(entityId(page)))
      },
      move(
        page: EntityReference,
        guide: EntityReference,
        position: number,
        options?: { transient?: boolean },
      ) {
        access.command(
          'guide.move',
          entityId(page),
          entityId(guide),
          position,
          options,
        )
      },
      remove(
        page: EntityReference,
        guide: EntityReference,
        options?: { transient?: boolean },
      ) {
        access.command('guide.remove', entityId(page), entityId(guide), options)
      },
    },
    rendering: {
      get active() {
        return access.store().rendering.active
      },
      cancel: () => access.command('export.cancel'),
      get pausable() {
        return access.store().rendering.pausable
      },
      pause: () => access.command('export.pause'),
      get paused() {
        return access.store().rendering.paused
      },
      get progress() {
        return { ...access.store().rendering.progress }
      },
      resume: () => access.command('export.resume'),
    },
    view: {
      get activeTool() {
        return access.store().view.activeTool
      },
      get canvasBackground() {
        return access.store().view.canvasBackground
      },
      get canvasBackgroundPreset() {
        return access.store().view.canvasBackgroundPreset
      },
      centerPages: (page) =>
        access.command(
          'view.centerPages',
          page === undefined ? undefined : entityId(page),
        ),
      fit: () => access.command('view.zoomFit'),
      setCanvasBackground: (preset, customColor) =>
        access.command('canvas.setBackground', preset, customColor),
      get settings() {
        return { ...access.store().view.settings }
      },
      setTool: (tool) => access.command('view.setTool', tool),
      setZoom: (value) => access.command('view.setZoom', value),
      updateSettings: (patch) => access.command('view.updateSettings', patch),
      get zoom() {
        return access.store().view.zoom
      },
      zoomActual: () => access.command('view.zoomActual'),
    },
  }
}

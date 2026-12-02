/**
 * 参考线交互：拖动已有参考线；拖出页面范围时删除该参考线。
 * （从标尺新建参考线由标尺组件调用同一拖拽函数。）
 */

import type { DragSession } from '../../core/pointer-drag'
import type { Guide, PageNode } from '../../core/types'
import type { EditorStore } from '../stores/editor-store'

import { globalToLocal } from '../../core/coordinate-space'
import { clamp } from '../../core/units'
import { getStageService } from '../services/stage-service'
import { startStagePointerDrag } from './pointer-drag'

/** 启动参考线拖拽交互的选项。 */
export interface BeginGuideDragOptions {
  /** 拖拽未越过移动阈值时是否丢弃该参考线（用于从标尺点击新建但未拖出的场景） */
  discardIfUnmoved?: boolean
}

export function beginGuideDrag(
  store: EditorStore,
  event: PointerEvent,
  page: PageNode,
  guide: Guide,
  options: BeginGuideDragOptions = {},
): void {
  // 参考线锁定时禁止拖动 / 拖出删除 / 拖出新建（标尺入口同样被守卫，见 ruler.vue）
  if (store.view.settings.guidesLocked) {
    return
  }
  const target = event.currentTarget as HTMLElement
  const origin = store.view.originOf(page.id)
  if (!origin) {
    return
  }
  const zoom = store.view.zoom
  const isHorizontal = guide.orientation === 'horizontal'
  const pageExtent = isHorizontal ? page.height : page.width

  // 拖拽期间由画布级图层呈现，避免页面裁剪参考线。
  store.view.setDraggingGuide({ guideId: guide.id, pageId: page.id })

  startStagePointerDrag(store, {
    onEnd(_session, dragged) {
      store.view.setDraggingGuide(null)

      if (options.discardIfUnmoved && !dragged) {
        // 纯点击未拖动：草稿直接丢弃，文档无变化，不产生历史
        store.guide.remove(page.id, guide.id, { transient: true })
        return
      }

      const moved = store.guide.get(page.id, guide.id)
      if (moved && (moved.position < 0 || moved.position > pageExtent)) {
        store.guide.remove(page.id, guide.id, { transient: true })
      } else if (moved) {
        store.guide.move(
          page.id,
          guide.id,
          clamp(moved.position, 0, pageExtent),
          { transient: true },
        )
      }
      store.history.commit()
    },
    onMove(session: DragSession) {
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
      )
      const local = globalToLocal(origin, current)
      let position = isHorizontal ? local.y : local.x
      // 按住 Shift 时吸附到标尺刻度（以网格间距近似，同 PS 的 Shift 精确对齐）
      if (session.event.shiftKey && store.view.settings.gridSize > 0) {
        position =
          Math.round(position / store.view.settings.gridSize) *
          store.view.settings.gridSize
      }
      store.guide.move(page.id, guide.id, position, { transient: true })
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: getStageService(store).contentMmFromClient(
      event.clientX,
      event.clientY,
      zoom,
    ),
    tag: 'guide',
    target,
    threshold: 1,
  })
}

/**
 * 统一的指针拖拽会话：setPointerCapture + window 级 move/up 监听，
 * 供移动 / 缩放 / 旋转 / 框选 / 画参考线等交互复用。
 * 会话越过阈值真正开始拖动时广播 drag:start，结束时广播 drag:end（事件总线见 events.ts）。
 */

import type { DesignerEventMap, TypedEventBus } from './events'
import type { Point } from './geometry'

import { getEventBus } from './events'

const scopes = new WeakMap<
  Element,
  { events: TypedEventBus<DesignerEventMap>; handles: Set<PointerDragHandle> }
>()

export function registerDragScope(
  root: Element,
  events: TypedEventBus<DesignerEventMap>,
): () => void {
  const scope = { events, handles: new Set<PointerDragHandle>() }
  scopes.set(root, scope)
  return () => {
    for (const handle of scope.handles) {
      handle.cancel()
    }
    scopes.delete(root)
  }
}

export interface DragSession {
  /** 原始 PointerEvent */
  event: PointerEvent
  /** 最近一次 move 事件的位置 */
  lastPoint: Point
  /** 本次拖拽起始的页面坐标（由调用方换算好传入） */
  startPoint: Point
}

export interface PointerDragOptions {
  cancelOnBlur?: boolean
  onCancel?: (session: DragSession, moved: boolean) => void
  onEnd?: (session: DragSession, moved: boolean) => void
  onMove?: (session: DragSession) => void
  pointerId: number
  /** 指针按下时的屏幕坐标，仅用于阈值判定；缺省时退回用 startPoint（毫米）比较 */
  startClient?: Point
  /** 位置变化阈值（CSS px）：小于该值不触发 onMove，用于区分"点击"与"拖动" */
  startPoint: Point
  /** 交互标识（move / resize / rotate / marquee / create / guide），随 drag 事件广播 */
  tag?: string
  /** 触发拖拽的元素，将对其进行 setPointerCapture */
  target: Element
  threshold?: number
}

export interface PointerDragHandle {
  (): void
  cancel(): void
}

/** 返回幂等结束函数，供调用方在卸载或替换会话时释放监听。 */
export function startPointerDrag(
  options: PointerDragOptions,
): PointerDragHandle {
  const { pointerId, startPoint, target } = options
  const threshold = options.threshold ?? 0
  let active = false
  let ended = false
  const tag = options.tag ?? 'unknown'
  const thresholdOrigin = options.startClient ?? startPoint
  let ancestor: Element | null = target
  let scope: ReturnType<typeof scopes.get>
  while (ancestor && !scope) {
    scope = scopes.get(ancestor)
    ancestor = ancestor.parentElement
  }
  const bus = scope?.events ?? getEventBus()

  try {
    ;(target as HTMLElement).setPointerCapture?.(pointerId)
  } catch {
    // 部分元素不支持 capture，window 监听仍然有效
  }

  const session: DragSession = {
    event: null as unknown as PointerEvent,
    lastPoint: { ...startPoint },
    startPoint: { ...startPoint },
  }

  const onMove = (event: PointerEvent) => {
    if (ended || event.pointerId !== pointerId) {
      return
    }
    session.event = event
    session.lastPoint = { x: event.clientX, y: event.clientY }
    if (!active) {
      const dist = Math.hypot(
        session.lastPoint.x - thresholdOrigin.x,
        session.lastPoint.y - thresholdOrigin.y,
      )
      if (dist < threshold) {
        return
      }
      active = true
      bus.emit('drag:start', { tag })
    }
    options.onMove?.(session)
  }

  function finish(cancelled = false): void {
    if (ended) {
      return
    }

    ended = true
    scope?.handles.delete(handle)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    window.removeEventListener('blur', cancel)
    try {
      ;(target as HTMLElement).releasePointerCapture?.(pointerId)
    } catch {
      // 忽略：capture 可能已随元素移除
    }
    if (active) {
      bus.emit('drag:end', { moved: active, tag })
    }
    if (cancelled && options.onCancel) {
      options.onCancel(session, active)
    } else {
      options.onEnd?.(session, active)
    }
  }

  function onUp(event: PointerEvent): void {
    if (event.pointerId === pointerId) {
      finish()
    }
  }

  function cancel(): void {
    finish(true)
  }

  function onCancel(event: PointerEvent): void {
    if (event.pointerId === pointerId) {
      cancel()
    }
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  if (options.cancelOnBlur) {
    window.addEventListener('blur', cancel)
  }

  const handle: PointerDragHandle = Object.assign(() => finish(), { cancel })
  scope?.handles.add(handle)
  return handle
}

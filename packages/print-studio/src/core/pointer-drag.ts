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

/**
 * 在根元素上登记拖拽作用域：其子元素发起的拖拽会话会使用该作用域的事件总线
 * 发射 `drag:start` / `drag:end`（向上逐层查找，找不到时退回全局事件总线）。
 * 返回的清理函数会取消该作用域下所有进行中的拖拽会话。
 */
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

/** 单次拖拽会话的上下文，通过回调参数暴露给调用方。 */
export interface DragSession {
  /** 最近一次触发的 PointerEvent（随 move 更新） */
  event: PointerEvent
  /** 最近一次 move 事件的位置 */
  lastPoint: Point
  /** 本次拖拽起始的页面坐标（由调用方换算好传入） */
  startPoint: Point
}

/** {@link startPointerDrag} 的选项。 */
export interface PointerDragOptions {
  /** 窗口失焦时取消拖拽。 */
  cancelOnBlur?: boolean
  /** 越过拖动阈值后再捕获指针，让未拖动的点击保留原目标。 */
  captureAfterThreshold?: boolean
  /** 会话被取消（pointercancel / 失焦 / 手动取消）时调用；未提供时回退 `onEnd`。 */
  onCancel?: (session: DragSession, moved: boolean) => void
  /** 指针抬起正常结束时调用；`moved` 表示是否真正发生了拖动。 */
  onEnd?: (session: DragSession, moved: boolean) => void
  /** 越过阈值后每次指针移动调用。 */
  onMove?: (session: DragSession) => void
  /** 触发拖拽的 `PointerEvent.pointerId`，会话只响应该指针。 */
  pointerId: number
  /** 指针按下时的屏幕坐标，仅用于阈值判定；缺省时退回用 startPoint（毫米）比较 */
  startClient?: Point
  /** 本次拖拽起始的页面坐标（由调用方换算好传入），写入会话的 startPoint。 */
  startPoint: Point
  /** 交互标识（move / resize / rotate / marquee / create / guide），随 drag 事件广播 */
  tag?: string
  /** 触发拖拽的元素，将对其进行 setPointerCapture */
  target: Element
  /** 位置变化阈值（CSS px），缺省为 0（立即开始）。 */
  threshold?: number
}

/**
 * 拖拽会话句柄：调用即正常结束会话（等同指针抬起），
 * `cancel()` 强制取消（触发 `onCancel` 而非 `onEnd`）。
 */
export interface PointerDragHandle {
  /** 正常结束当前拖拽会话，释放指针捕获与窗口监听并触发 `onEnd`。 */
  (): void
  /** 强制取消当前拖拽会话，释放指针捕获与窗口监听并触发 `onCancel`。 */
  cancel(): void
}

/**
 * 启动指针拖拽会话：默认立即捕获指针并监听 window 级 move / up / cancel 事件，
 * 越过阈值时广播 `drag:start`，结束时广播 `drag:end`。
 * 返回幂等的结束句柄，供调用方在卸载或替换会话时释放监听。
 */
export function startPointerDrag(
  options: PointerDragOptions,
): PointerDragHandle {
  const { pointerId, startPoint, target } = options
  const threshold = options.threshold ?? 0
  let active = false
  let captured = false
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

  if (!options.captureAfterThreshold) {
    capturePointer()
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
      if (options.captureAfterThreshold) {
        capturePointer()
      }
      active = true
      bus.emit('drag:start', { tag })
    }
    options.onMove?.(session)
  }

  /** 尝试为当前会话捕获指针；失败时继续使用 window 监听。 */
  function capturePointer(): void {
    if (!target.setPointerCapture) {
      return
    }
    try {
      target.setPointerCapture(pointerId)
      captured = true
    } catch {
      // 非活动指针或已脱离文档的元素可能无法捕获。
    }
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
    if (captured) {
      try {
        target.releasePointerCapture?.(pointerId)
      } catch {
        // 忽略：capture 可能已随元素移除
      }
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

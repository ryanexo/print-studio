/**
 * 舞台服务：持有画布滚动容器 / 内容容器的 DOM 引用，提供
 * "屏幕坐标 → 内容毫米坐标"的统一换算（自动包含滚动与缩放）。
 * 服务不持有业务状态，组件（stage）负责注册引用。
 *
 * 另含舞台控制器插槽：适应窗口 / 重置缩放 / 滚动到页面等"舞台能力"由
 * canvas-stage 注册到此处，命令层与扩展经 getStageController() 调用，
 * 无需持有组件引用（可替换：任何实现了 StageController 的组件都可接管舞台）。
 */

import { shallowRef } from 'vue'

import type { Point } from '../../core/geometry'
import type { PageNode } from '../../core/types'

import { clientToGlobal } from '../../core/coordinate-space'
import { PX_PER_MM } from '../../core/units'

export function createStageService() {
  const scrollElRef = shallowRef<HTMLElement | null>(null)
  const contentElRef = shallowRef<HTMLElement | null>(null)
  const controllerRef = shallowRef<null | StageController>(null)

  function registerStageElements(
    scrollEl: HTMLElement | null,
    contentEl: HTMLElement | null,
  ): void {
    scrollElRef.value = scrollEl
    contentElRef.value = contentEl
  }

  function getScrollElement(): HTMLElement | null {
    return scrollElRef.value
  }

  function registerStageController(controller: null | StageController): void {
    controllerRef.value = controller
  }

  function getStageController(): null | StageController {
    return controllerRef.value
  }

  /** 屏幕坐标 → 内容空间毫米（内容空间原点 = 内容容器左上角） */
  function contentMmFromClient(
    clientX: number,
    clientY: number,
    zoom: number,
  ): Point {
    const contentEl = contentElRef.value
    if (!contentEl) {
      return { x: 0, y: 0 }
    }
    const rect = contentEl.getBoundingClientRect()
    const scale = PX_PER_MM * zoom
    return clientToGlobal(rect, { x: clientX, y: clientY }, scale)
  }

  /** 把内容空间中的某个毫米点滚动到视口内的指定屏幕位置 */
  function scrollToContentPoint(
    pointMm: Point,
    viewportX: number,
    viewportY: number,
    zoom: number,
  ): void {
    const scrollEl = scrollElRef.value
    const contentEl = contentElRef.value
    if (!scrollEl || !contentEl) {
      return
    }
    const viewport = scrollEl.getBoundingClientRect()
    const content = contentEl.getBoundingClientRect()
    const scale = PX_PER_MM * zoom
    scrollEl.scrollLeft +=
      content.left - viewport.left + pointMm.x * scale - viewportX
    scrollEl.scrollTop +=
      content.top - viewport.top + pointMm.y * scale - viewportY
  }

  return {
    contentMmFromClient,
    getScrollElement,
    getStageController,
    registerStageController,
    registerStageElements,
    scrollToContentPoint,
  }
}

/** 舞台控制器接口，由画布舞台组件注册，供命令层与扩展控制画布视图与缩放。 */
export interface StageController {
  /** 保持当前画布缩放比例，将指定页面平滑滚动至视口中央；省略参数时居中全部页面的并集 */
  centerPages(page?: PageNode): void
  /** 自动调整画布缩放并滚动，使页面内容完整显示在视口内 */
  fitToViewport(): void
  /** 平滑滚动视口以定位到指定页面 */
  scrollToPage(page: PageNode): void
  /** 将画布缩放比例重置为 1:1 */
  zoomReset(): void
  /** 将画布缩放至指定倍率 */
  zoomTo?(value: number): void
}

const services = new WeakMap<object, ReturnType<typeof createStageService>>()
const defaultService = createStageService()

export function getStageService(
  owner?: object,
): ReturnType<typeof createStageService> {
  if (!owner) {
    return defaultService
  }
  const service = services.get(owner)
  return service ?? defaultService
}

export function bindStageService(owner: object): void {
  services.set(owner, createStageService())
}

export const {
  contentMmFromClient,
  getScrollElement,
  getStageController,
  registerStageController,
  registerStageElements,
  scrollToContentPoint,
} = defaultService

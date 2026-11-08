import { useRafFn } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import type { EditorContext } from '../context/editor-context'

import {
  isTutorialInteractionAllowed,
  TUTORIAL_GUARDED_EVENTS,
} from './interaction-guard'
import {
  performTutorialOperation,
  resolveTutorialTarget,
  restoreTutorialContext,
  waitForTutorialDelay,
} from './playback'

const OBSERVED_EVENTS = ['click', 'contextmenu', 'change']

export function useTutorialPlayback(
  ctx: EditorContext,
  getRoot: () => HTMLElement | undefined,
) {
  const tutorial = ctx.store().tutorial
  const target = ref<HTMLElement>()
  const rectangle = ref({ height: 0, left: 0, top: 0, width: 0 })
  /** 设计器根容器尺寸：教程浮层限制在该范围内（lib 模式可嵌入非全屏容器） */
  const container = ref({ height: 0, width: 0 })
  let controller = new AbortController()
  let playGeneration = 0
  let attachedWindow: undefined | Window
  let missingSince = 0
  let unavailableReported = false
  let recoveries = { attempts: 0, index: -1 }
  const ringStyle = computed(() => {
    return {
      height: `${rectangle.value.height}px`,
      left: `${rectangle.value.left}px`,
      top: `${rectangle.value.top}px`,
      width: `${rectangle.value.width}px`,
    }
  })
  const drawingStyle = computed(() => {
    const drawing = tutorial.operation?.drawing
    const page = ctx.store().scope.active
    const scale = rectangle.value.width / page.width
    if (!drawing) {
      return {}
    }
    return {
      '--tutorial-drag-x': `${drawing.width * scale}px`,
      '--tutorial-drag-y': `${drawing.height * scale}px`,
      height: `${drawing.height * scale}px`,
      left: `${rectangle.value.left + drawing.x * scale}px`,
      top: `${rectangle.value.top + drawing.y * scale}px`,
      width: `${drawing.width * scale}px`,
    }
  })

  function updateTarget(): void {
    const root = getRoot()
    const operation = tutorial.operation
    if (!root || !operation || tutorial.phase !== 'running') {
      target.value = undefined
      return
    }

    attachListeners(root.ownerDocument)
    const element = resolveTutorialTarget(ctx, root, operation.target)
    const bounds = element?.getBoundingClientRect()
    if (!element || !bounds || bounds.width <= 0 || bounds.height <= 0) {
      target.value = undefined
      watchMissingTarget()
      return
    }
    missingSince = 0
    unavailableReported = false

    if (target.value !== element) {
      target.value = element
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }

    // 坐标换算为相对设计器根容器，浮层以容器为定位参照而非视口
    const origin = root.getBoundingClientRect()
    const nextContainer = { height: origin.height, width: origin.width }
    if (JSON.stringify(nextContainer) !== JSON.stringify(container.value)) {
      container.value = nextContainer
    }
    const nextRectangle = {
      height: bounds.height,
      left: bounds.left - origin.left,
      top: bounds.top - origin.top,
      width: bounds.width,
    }
    if (JSON.stringify(nextRectangle) !== JSON.stringify(rectangle.value)) {
      rectangle.value = nextRectangle
    }
  }

  /**
   * 兜底看门狗：目标持续缺失（弹窗被关、元素被删、菜单被收起等）时，
   * 自动恢复当前操作所需的界面上下文，保证教程流程永不中断。
   */
  function watchMissingTarget(): void {
    if (tutorial.executing || tutorial.phase !== 'running') {
      missingSince = 0
      return
    }
    const now = performance.now()
    if (!missingSince) {
      missingSince = now
      return
    }
    if (now - missingSince > 1200) {
      missingSince = 0
      void recover().catch(capturePlaybackError)
    }
  }

  async function recover(): Promise<void> {
    const root = getRoot()
    if (!root || tutorial.executing || tutorial.phase !== 'running') {
      return
    }
    const index = tutorial.current
    if (recoveries.index !== index) {
      recoveries = { attempts: 0, index }
    }
    recoveries.attempts += 1
    if (recoveries.attempts > 3) {
      if (!unavailableReported) {
        unavailableReported = true
        const operation = tutorial.operation
        await capturePlaybackError(
          new DesignerException(
            trans('designer.tutorialPlayback.targetUnavailable', {
              action: operation?.title ?? '',
            }),
            { code: 'tutorial.target-unavailable' },
          ),
        )
      }
      return
    }
    const signal = controller.signal
    tutorial.setExecuting(true)
    try {
      await restoreTutorialContext(
        ctx,
        root,
        tutorial.operations,
        index,
        signal,
      )
    } finally {
      if (!signal.aborted) {
        tutorial.setExecuting(false)
      }
    }
  }

  async function demonstrate(): Promise<void> {
    const root = getRoot()
    const operation = tutorial.operation
    if (
      !root ||
      !operation ||
      tutorial.executing ||
      tutorial.phase !== 'running'
    ) {
      return
    }
    tutorial.setExecuting(true)
    const current = tutorial.current
    const signal = controller.signal
    try {
      try {
        await performTutorialOperation(ctx, root, operation, signal)
      } catch (error) {
        if (
          !(error instanceof DesignerException) ||
          error.code !== 'tutorial.target-unavailable'
        ) {
          throw error
        }
        await restoreTutorialContext(
          ctx,
          root,
          tutorial.operations,
          tutorial.current,
          signal,
        )
        await performTutorialOperation(ctx, root, operation, signal)
      }
      if (
        !signal.aborted &&
        tutorial.phase === 'running' &&
        tutorial.current === current
      ) {
        tutorial.next()
      }
    } catch (error) {
      if (!signal.aborted) {
        tutorial.setPlaying(false)
        await ctx.errors.capture(error, { source: 'tutorial.playback' })
      }
    } finally {
      if (!signal.aborted) {
        tutorial.setExecuting(false)
      }
    }
  }

  async function play(): Promise<void> {
    const generation = ++playGeneration
    const signal = controller.signal
    while (
      tutorial.playing &&
      tutorial.phase === 'running' &&
      !signal.aborted &&
      generation === playGeneration
    ) {
      await waitForTutorialDelay(tutorial.interval, signal)
      if (
        !tutorial.playing ||
        signal.aborted ||
        generation !== playGeneration
      ) {
        break
      }
      await demonstrate()
    }
  }

  function togglePlaying(): void {
    tutorial.setPlaying(!tutorial.playing)
  }

  /**
   * 教程播放期间的唯一交互闸门：只放行当前操作的预期输入，其余一律拦截。
   * 自动演示产生的合成事件不受限；演示期间真实用户输入同样被拦截。
   */
  function guardInteraction(event: Event): void {
    if (tutorial.phase !== 'running') {
      return
    }
    if (tutorial.executing && !event.isTrusted) {
      return
    }

    const allowed = isTutorialInteractionAllowed(event, {
      executing: tutorial.executing,
      operation: tutorial.operation,
      target: target.value,
    })
    if (!allowed) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }

  function observeAction(event: Event): void {
    const element = target.value
    const operation = tutorial.operation
    if (
      !element ||
      !operation ||
      tutorial.executing ||
      tutorial.phase !== 'running' ||
      !(event.target instanceof Node) ||
      !element.contains(event.target)
    ) {
      return
    }
    const matchesClick = operation.action === 'click' && event.type === 'click'
    const matchesContext =
      operation.action === 'contextmenu' && event.type === 'contextmenu'
    const matchesInput =
      operation.action === 'input' &&
      event.type === 'change' &&
      (event.target as HTMLInputElement).value === operation.value
    if (!matchesClick && !matchesContext && !matchesInput) {
      return
    }
    const current = tutorial.current
    const signal = controller.signal
    void waitForTutorialDelay(350, signal)
      .then(() => {
        if (
          !signal.aborted &&
          tutorial.phase === 'running' &&
          tutorial.current === current
        ) {
          tutorial.next()
        }
      })
      .catch(capturePlaybackError)
  }

  async function capturePlaybackError(error: unknown): Promise<void> {
    tutorial.setPlaying(false)
    await ctx.errors.capture(error, { source: 'tutorial.playback' })
  }

  /** 监听挂在 window 捕获阶段，先于应用内任何 document / 元素监听器；闸门先于观察者注册 */
  function attachListeners(owner: Document): void {
    const view = owner.defaultView
    if (!view || attachedWindow === view) {
      return
    }
    detachListeners()
    attachedWindow = view
    for (const event of TUTORIAL_GUARDED_EVENTS) {
      view.addEventListener(event, guardInteraction, {
        capture: true,
        passive: false,
      })
    }
    for (const event of OBSERVED_EVENTS) {
      view.addEventListener(event, observeAction, true)
    }
  }

  function detachListeners(): void {
    for (const event of TUTORIAL_GUARDED_EVENTS) {
      attachedWindow?.removeEventListener(event, guardInteraction, true)
    }
    for (const event of OBSERVED_EVENTS) {
      attachedWindow?.removeEventListener(event, observeAction, true)
    }
    attachedWindow = undefined
  }

  useRafFn(updateTarget)
  watch(
    () => tutorial.current,
    () => {
      target.value = undefined
    },
    { flush: 'sync' },
  )
  watch(
    () => tutorial.playing,
    (playing) => {
      if (playing) {
        void play().catch(capturePlaybackError)
      } else {
        playGeneration += 1
      }
    },
  )
  watch(
    () => tutorial.phase,
    (phase) => {
      controller.abort()
      controller = new AbortController()
      playGeneration += 1
      if (phase !== 'running') {
        tutorial.setPlaying(false)
      }
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(() => {
    controller.abort()
    tutorial.setPlaying(false)
    detachListeners()
  })

  return {
    container,
    demonstrate,
    drawingStyle,
    ringStyle,
    target,
    togglePlaying,
  }
}

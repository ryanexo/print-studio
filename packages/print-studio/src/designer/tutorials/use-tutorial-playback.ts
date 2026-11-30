import { useRafFn } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import type { EditorContext } from '../context/editor-context'

import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'
import {
  findTarget,
  performTutorialOperation,
  resolveTutorialTarget,
  restoreTutorialContext,
  waitForTutorialDelay,
} from './playback'
import { useTutorialInteractionGuard } from './use-tutorial-interaction-guard'

export function useTutorialPlayback(
  ctx: EditorContext,
  getRoot: () => HTMLElement | undefined,
) {
  const tutorial = ctx.store().tutorial
  const target = ref<HTMLElement>()
  const rectangle = ref({ height: 0, left: 0, top: 0, width: 0 })
  let controller = new AbortController()
  let playGeneration = 0
  let activeOperation: Promise<void> | undefined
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

    const element = resolveTutorialTarget(ctx, root, operation.target)
    let bounds = element?.getBoundingClientRect()
    if (!element || !bounds || bounds.width <= 0 || bounds.height <= 0) {
      target.value = undefined
      watchMissingTarget()
      return
    }
    missingSince = 0
    unavailableReported = false
    tutorial.setUnavailable(null)

    if (target.value !== element) {
      target.value = element
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      bounds = element.getBoundingClientRect()
    }

    const nextRectangle = {
      height: bounds.height,
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
    }
    if (JSON.stringify(nextRectangle) !== JSON.stringify(rectangle.value)) {
      rectangle.value = nextRectangle
    }
  }

  /**
   * 兜底看门狗：界面更新导致目标持续缺失时，
   * 自动恢复当前操作所需的界面上下文，保证教程流程永不中断。
   */
  function watchMissingTarget(): void {
    if (
      tutorial.executing ||
      tutorial.transition !== 'idle' ||
      tutorial.phase !== 'running' ||
      Boolean(tutorial.unavailable)
    ) {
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
    if (
      !root ||
      tutorial.executing ||
      tutorial.transition !== 'idle' ||
      tutorial.phase !== 'running'
    ) {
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
    await runOperation(async (signal) => {
      const operation = tutorial.operations[index]
      try {
        await findTarget(ctx, root, operation, signal, 20)
        return
      } catch (error) {
        if (
          signal.aborted ||
          !(error instanceof DesignerException) ||
          error.code !== 'tutorial.target-unavailable'
        ) {
          throw error
        }
      }
      if (operation.restore) {
        await restoreCurrentOperation(signal)
      } else {
        await restoreTutorialContext(
          ctx,
          root,
          tutorial.operations,
          index,
          signal,
        )
      }
      await findTarget(ctx, root, operation, signal, 20)
    })
  }

  async function restoreCurrentOperation(signal: AbortSignal): Promise<void> {
    const operation = tutorial.operation
    if (!operation?.restore || signal.aborted) {
      return
    }
    const wasPlaying = tutorial.playing
    tutorial.setExecuting(false)
    tutorial.seek(tutorial.current, true)
    tutorial.setExecuting(true)
    await nextTick()
    if (signal.aborted || tutorial.phase !== 'running') {
      return
    }
    operation.restore(ctx)
    await nextTick()
    tutorial.setPlaying(wasPlaying)
  }

  function runOperation(
    operation: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    const signal = controller.signal
    tutorial.setExecuting(true)
    const pending = operation(signal)
      .catch(async (error: unknown) => {
        if (!signal.aborted) {
          await capturePlaybackError(error)
        }
      })
      .finally(() => {
        if (activeOperation === pending) {
          activeOperation = undefined
          tutorial.setExecuting(false)
        }
      })
    activeOperation = pending
    return pending
  }

  async function demonstrate(): Promise<void> {
    const root = getRoot()
    const operation = tutorial.operation
    if (
      !root ||
      !operation ||
      tutorial.executing ||
      tutorial.transition !== 'idle' ||
      tutorial.phase !== 'running'
    ) {
      return
    }
    const current = tutorial.current
    await runOperation(async (signal) => {
      try {
        await performTutorialOperation(ctx, root, operation, signal)
      } catch (error) {
        if (
          signal.aborted ||
          !(error instanceof DesignerException) ||
          error.code !== 'tutorial.target-unavailable'
        ) {
          throw error
        }
        if (operation.restore) {
          await restoreCurrentOperation(signal)
        } else {
          await restoreTutorialContext(
            ctx,
            root,
            tutorial.operations,
            tutorial.current,
            signal,
          )
        }
        await performTutorialOperation(ctx, root, operation, signal)
      }
      if (
        !signal.aborted &&
        tutorial.phase === 'running' &&
        tutorial.current === current
      ) {
        tutorial.next()
      }
    })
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

  function finishTransition(expected: typeof tutorial.transition): void {
    if (tutorial.transition === expected) {
      tutorial.setTransition('idle')
    }
  }

  async function seek(index: number): Promise<void> {
    const root = getRoot()
    if (
      !root ||
      tutorial.transition === 'seeking' ||
      tutorial.phase !== 'running' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= tutorial.operations.length ||
      index === tutorial.current
    ) {
      return
    }

    tutorial.setTransition('seeking')
    tutorial.setPlaying(false)
    playGeneration += 1
    const signal = controller.signal
    controller.abort()
    try {
      // 先等旧任务退出，避免未完成的命令在重建文档后继续修改界面。
      await activeOperation
      if (controller.signal !== signal || tutorial.phase !== 'running') {
        return
      }
      controller = new AbortController()
      tutorial.seek(index)
      if (tutorial.phase !== 'running') {
        return
      }
      await runOperation(async (replaySignal) => {
        await nextTick()
        if (replaySignal.aborted || tutorial.phase !== 'running') {
          return
        }
        const selected = tutorial.operation
        if (selected?.restore) {
          selected.restore(ctx)
          await nextTick()
          return
        }
        for (const operation of tutorial.operations.slice(0, index)) {
          if (replaySignal.aborted) {
            return
          }
          if (operation.action !== 'inspect') {
            await performTutorialOperation(ctx, root, operation, replaySignal, {
              replay: true,
            })
            await waitForTutorialDelay(350, replaySignal)
          }
        }
      })
    } catch (error) {
      await capturePlaybackError(error)
    } finally {
      finishTransition('seeking')
    }
  }

  async function pause(): Promise<void> {
    tutorial.setPlaying(false)
    playGeneration += 1
    if (!activeOperation || tutorial.transition !== 'idle') {
      return
    }

    tutorial.setTransition('stopping')
    try {
      await activeOperation
    } finally {
      finishTransition('stopping')
    }
  }

  function togglePlaying(): void {
    if (tutorial.playing) {
      void pause().catch(capturePlaybackError)
    } else if (tutorial.transition === 'idle') {
      tutorial.setPlaying(true)
    }
  }

  async function previous(): Promise<void> {
    await seek(tutorial.current - 1)
  }

  async function capturePlaybackError(error: unknown): Promise<void> {
    tutorial.setPlaying(false)
    if (
      error instanceof DesignerException &&
      error.code === 'tutorial.target-unavailable'
    ) {
      tutorial.setUnavailable(tutorial.operation?.title ?? '')
    }
    await ctx.errors.capture(error, { source: 'tutorial.playback' })
  }

  useTutorialInteractionGuard(ctx, getRoot)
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
    { immediate: true },
  )
  watch(
    () => tutorial.phase,
    (phase) => {
      controller.abort()
      controller = new AbortController()
      playGeneration += 1
      if (phase !== 'running') {
        tutorial.setPlaying(false)
        tutorial.setTransition('idle')
      }
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(() => {
    controller.abort()
    tutorial.setPlaying(false)
  })

  return {
    demonstrate,
    drawingStyle,
    pause,
    previous,
    ringStyle,
    seek,
    target,
    togglePlaying,
  }
}

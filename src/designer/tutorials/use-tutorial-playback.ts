import { useRafFn } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import type { EditorContext } from '../context/editor-context'

import {
  performTutorialOperation,
  resolveTutorialTarget,
  waitForTutorialDelay,
} from './playback'

export function useTutorialPlayback(
  ctx: EditorContext,
  getRoot: () => HTMLElement | undefined,
) {
  const tutorial = ctx.store().tutorial
  const target = ref<HTMLElement>()
  const rectangle = ref({ height: 0, left: 0, top: 0, width: 0 })
  let controller = new AbortController()
  let playGeneration = 0
  let attachedDocument: Document | undefined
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
      return
    }

    if (target.value !== element) {
      target.value = element
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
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
      await performTutorialOperation(ctx, root, operation, signal)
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

  function attachListeners(owner: Document): void {
    if (attachedDocument === owner) {
      return
    }
    detachListeners()
    attachedDocument = owner
    for (const event of ['click', 'contextmenu', 'change']) {
      owner.addEventListener(event, observeAction, true)
    }
  }

  function detachListeners(): void {
    for (const event of ['click', 'contextmenu', 'change']) {
      attachedDocument?.removeEventListener(event, observeAction, true)
    }
    attachedDocument = undefined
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

  return { demonstrate, drawingStyle, ringStyle, target, togglePlaying }
}

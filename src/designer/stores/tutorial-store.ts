import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef } from 'vue'

import type { TutorialEditor, TutorialScript } from '../tutorials/types'
import type { createUiStore } from './ui-store'
import type { createViewStore } from './view-store'

import {
  builtinTutorials,
  tutorialCourseLabel,
  tutorialSteps,
} from '../tutorials/builtins'

export function createTutorialStore(
  deps: TutorialEditor & {
    beginSession(): boolean
    finishSession(keep: boolean): void
    ui: Pick<ReturnType<typeof createUiStore>, 'closeDialog' | 'toast'>
    view: Pick<
      ReturnType<typeof createViewStore>,
      'settings' | 'updateSettings'
    >
  },
) {
  return defineStore('editor-tutorial', () => {
    const phase = ref<'finish' | 'idle' | 'list' | 'running'>('idle')
    const courseId = ref<null | string>(null)
    const current = ref(0)
    const scriptSource = shallowRef<TutorialScript>([])
    const operations = computed(() => {
      const script = scriptSource.value
      return typeof script === 'function' ? script() : script
    })
    const playing = ref(false)
    const executing = ref(false)
    const transition = ref<'idle' | 'seeking' | 'stopping'>('idle')
    const interval = ref(1200)
    const unavailable = ref<null | string>(null)
    const operation = computed(() => operations.value[current.value])
    const previousSettings = ref<null | typeof deps.view.settings>(null)
    const course = computed(() =>
      builtinTutorials.find((item) => item.id === courseId.value),
    )

    function open(): void {
      if (phase.value === 'running' || phase.value === 'finish') {
        return
      }
      phase.value = 'list'
    }

    function close(): void {
      if (phase.value === 'list') {
        phase.value = 'idle'
      }
    }

    function start(id: string, script: TutorialScript = []): void {
      const selected = builtinTutorials.find((item) => item.id === id)
      if (!selected || phase.value !== 'list') {
        return
      }

      if (!deps.beginSession()) {
        return
      }

      previousSettings.value = cloneDeep(deps.view.settings)
      courseId.value = id
      current.value = 0
      unavailable.value = null
      scriptSource.value = script
      playing.value = operations.value.length > 0
      executing.value = false
      transition.value = 'idle'
      phase.value = 'running'
      deps.document.rename(tutorialCourseLabel(id, 'title'))
      deps.ui.closeDialog()
      deps.view.updateSettings({ previewWithData: false, showMargins: true })
    }

    function next(): void {
      if (phase.value !== 'running' || !course.value) {
        return
      }

      const nextIndex = current.value + 1
      if (operations.value.length > 0) {
        if (nextIndex >= operations.value.length) {
          requestFinish()
        } else {
          current.value = nextIndex
        }
        return
      }
      const step = tutorialSteps[nextIndex]
      if (!step) {
        requestFinish()
        return
      }

      step.apply?.(deps, course.value)
      current.value = nextIndex
    }

    function requestFinish(): void {
      if (phase.value === 'running') {
        playing.value = false
        deps.ui.closeDialog()
        phase.value = 'finish'
      }
    }

    function seek(index: number, restoreCurrent = false): void {
      if (
        phase.value !== 'running' ||
        !courseId.value ||
        executing.value ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= operations.value.length ||
        (index === current.value && !restoreCurrent)
      ) {
        return
      }

      playing.value = false
      deps.ui.closeDialog()
      deps.finishSession(false)
      if (!deps.beginSession()) {
        finish(false)
        return
      }
      deps.document.rename(tutorialCourseLabel(courseId.value, 'title'))
      deps.view.updateSettings({ previewWithData: false, showMargins: true })
      current.value = index
      unavailable.value = null
    }

    function finish(keep: boolean): void {
      if (phase.value !== 'running' && phase.value !== 'finish') {
        return
      }

      deps.ui.closeDialog()
      deps.finishSession(keep)
      if (previousSettings.value) {
        deps.view.updateSettings(previousSettings.value)
      }
      previousSettings.value = null
      unavailable.value = null
      playing.value = false
      executing.value = false
      scriptSource.value = []
      courseId.value = null
      phase.value = 'idle'
      transition.value = 'idle'
    }

    function setPlaying(value: boolean): void {
      playing.value =
        value && phase.value === 'running' && transition.value === 'idle'
    }

    function setExecuting(value: boolean): void {
      executing.value = value
    }

    function setTransition(value: typeof transition.value): void {
      transition.value = value
    }

    function setUnavailable(value: null | string): void {
      unavailable.value = value
    }

    function setInterval(value: number): void {
      interval.value = Math.max(200, value)
    }

    onScopeDispose(() => finish(false))

    return {
      close,
      course,
      courseId,
      current,
      executing,
      finish,
      interval,
      next,
      open,
      operation,
      operations,
      phase,
      playing,
      requestFinish,
      seek,
      setExecuting,
      setInterval,
      setPlaying,
      setTransition,
      setUnavailable,
      start,
      transition,
      unavailable,
    }
  })()
}

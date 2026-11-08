import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'

import type { TutorialEditor } from '../tutorials/types'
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

    function start(id: string): void {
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
        deps.ui.closeDialog()
        phase.value = 'finish'
      }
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
      courseId.value = null
      phase.value = 'idle'
    }

    onScopeDispose(() => finish(false))

    return {
      close,
      course,
      courseId,
      current,
      finish,
      next,
      open,
      phase,
      requestFinish,
      start,
    }
  })()
}

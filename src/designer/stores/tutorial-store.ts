import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef } from 'vue'

import { iterateElementContainers } from '@/core/document-model'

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
    const interval = ref(1200)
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
      scriptSource.value = script
      playing.value = false
      executing.value = false
      phase.value = 'running'
      deps.document.rename(tutorialCourseLabel(id, 'title'))
      deps.ui.closeDialog()
      deps.view.updateSettings({ previewWithData: false, showMargins: true })
    }

    /**
     * 清理用户自由探索时误绘的元素：只保留脚本中声明过的教程元素，
     * 使文档始终严格按预期数据演进。
     */
    function discardStrayElements(): void {
      if (operations.value.length === 0) {
        return
      }
      const expectedElementIds = new Set(
        operations.value.flatMap((item) => item.elementId ?? []),
      )
      const strayElementIds = iterateElementContainers(deps.document.data)
        .flatMap((page) => page.elements)
        .filter((node) => !expectedElementIds.has(node.id))
        .map((node) => node.id)
      if (strayElementIds.length > 0) {
        deps.element.removeIds(strayElementIds)
      }
    }

    function next(): void {
      if (phase.value !== 'running' || !course.value) {
        return
      }

      discardStrayElements()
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
      playing.value = false
      executing.value = false
      scriptSource.value = []
      courseId.value = null
      phase.value = 'idle'
    }

    function setPlaying(value: boolean): void {
      playing.value = value && phase.value === 'running'
    }

    function setExecuting(value: boolean): void {
      executing.value = value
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
      setExecuting,
      setInterval,
      setPlaying,
      start,
    }
  })()
}

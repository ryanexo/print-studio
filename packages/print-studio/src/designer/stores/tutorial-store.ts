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

/**
 * 教程 store：内置教程课程的选择、步骤推进与播放控制。
 *
 * 职责：
 * - 阶段状态机 `phase`：`idle` → `list`（课程列表）→ `running`（播放）→ `finish`（结束确认）→ `idle`；
 * - `open()` / `close()`：打开与关闭课程列表；
 * - `start(id, script)`：开始课程——经宿主会话钩子（`beginSession` / `finishSession`）进入教程环境，
 *   文档重命名为课程标题并切换到教学视图设置；
 * - 步骤推进：`next()` 前进一步；`seek(index)` 跳转到指定步骤（重建教程会话）；
 * - 自动播放：`playing` 控制播放开关，`setInterval` 设置步进间隔；`requestFinish()` 进入结束确认；
 * - `finish(keep)`：结束课程，按 `keep` 决定是否保留教程环境，并恢复开始前的视图设置。
 *
 * 经聚合入口装配依赖，通过 `store.tutorial.*` 命名空间访问。
 *
 * @example
 * ```ts
 * store.tutorial.open()
 * store.tutorial.start('delivery-basics')
 * ```
 */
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
    /** 自动播放的步进间隔（ms），下限 200。 */
    const interval = ref(1200)
    /** 当前步骤不可用的提示文案；步骤可执行时为 `null`。 */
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

    /** 开始指定课程；仅在课程列表阶段有效，宿主会话不可进入时忽略。 */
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

    /** 跳转到指定步骤：重建教程会话并重放前序状态；播放中调用时先暂停。 */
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

    /** 结束课程：按 `keep` 决定是否保留教程环境，并恢复开始前的视图设置。 */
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

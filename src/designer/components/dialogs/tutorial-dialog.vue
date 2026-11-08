<script setup lang="ts">
import { computed, inject, ref } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
import { PopupContainerKey } from '@/components/popup-layer/container'
import { MENU_KEEP_OPEN_CLASS } from '@/designer/commands/menu-interaction'
import { useEditorContext } from '@/designer/context/editor-context'
import {
  builtinTutorials,
  tutorialCourseLabel,
} from '@/designer/tutorials/builtins'
import { useTutorialPlayback } from '@/designer/tutorials/use-tutorial-playback'
import { trans } from '@/locales/runtime'

const ctx = useEditorContext()
const store = ctx.store()
const tutorial = store.tutorial
const host = ref<HTMLElement>()
const playback = useTutorialPlayback(
  ctx,
  () => host.value?.closest<HTMLElement>('[data-designer-shell]') ?? undefined,
)
const popupContainer = inject(PopupContainerKey, undefined)
const POPUP_WIDTH = 320
const POPUP_HEIGHT = 168
const POPUP_GAP = 14
const POPUP_MARGIN = 8
/** 引导气泡：优先置于目标下方，空间不足时翻到上方，并限制在设计器容器内 */
const popupStyle = computed(() => {
  const targetStyle = playback.ringStyle.value
  const left = Number.parseFloat(targetStyle.left)
  const top = Number.parseFloat(targetStyle.top)
  const height = Number.parseFloat(targetStyle.height)
  const { height: containerHeight, width: containerWidth } =
    playback.container.value
  const maxLeft = Math.max(
    POPUP_MARGIN,
    containerWidth - POPUP_WIDTH - POPUP_MARGIN,
  )
  const style: Record<string, string> = {
    left: `${Math.min(Math.max(POPUP_MARGIN, left), maxLeft)}px`,
    width: `${POPUP_WIDTH}px`,
  }
  const belowTop = top + height + POPUP_GAP

  if (
    belowTop + POPUP_HEIGHT <= containerHeight - POPUP_MARGIN ||
    top < POPUP_HEIGHT
  ) {
    style.top = `${Math.min(belowTop, Math.max(POPUP_MARGIN, containerHeight - POPUP_HEIGHT - POPUP_MARGIN))}px`
  } else {
    style.bottom = `${Math.max(POPUP_MARGIN, containerHeight - top + POPUP_GAP)}px`
  }

  return style
})

function dispatch(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

function exit(): void {
  dispatch('tutorial.exit')
}

function changeSpeed(event: Event): void {
  tutorial.setInterval(Number((event.target as HTMLSelectElement).value))
}
</script>

<template>
  <div ref="host" class="tutorial-guide">
    <base-dialog
      :visible="tutorial.phase === 'list'"
      :title="trans('designer.tutorial.menuItem')"
      :width="660"
      :footer="false"
      @close="tutorial.close()"
    >
      <p class="tutorial-guide__intro">
        {{ trans('designer.tutorial.intro') }}
      </p>
      <div class="tutorial-guide__list">
        <button
          v-for="course in builtinTutorials"
          :key="course.id"
          class="tutorial-guide__course"
          @click="dispatch('tutorial.start', course.id)"
        >
          <strong>
            {{ tutorialCourseLabel(course.id, 'title') }}
          </strong>
          <span>
            {{ tutorialCourseLabel(course.id, 'description') }}
          </span>
          <small>
            {{
              trans('designer.tutorial.courseMeta', {
                width: course.width,
                height: course.height,
                count: trans('designer.tutorialPlayback.detailedSteps'),
              })
            }}
          </small>
        </button>
      </div>
    </base-dialog>
    <teleport :to="popupContainer?.() ?? 'body'">
      <div v-if="tutorial.phase === 'running'" class="tutorial-guide__layer">
        <div
          v-if="playback.target.value && tutorial.operation"
          :key="`popup-${tutorial.current}`"
          class="tutorial-guide__popup"
          :class="MENU_KEEP_OPEN_CLASS"
          :style="popupStyle"
          role="dialog"
        >
          <strong class="tutorial-guide__popup-title">
            {{ tutorial.operation.title }}
          </strong>
          <p class="tutorial-guide__body">{{ tutorial.operation.body }}</p>
          <div class="tutorial-guide__popup-actions">
            <button @click="exit">{{ trans('designer.tutorial.exit') }}</button>
            <button
              class="tutorial-guide__primary"
              :disabled="tutorial.executing"
              @click="playback.demonstrate()"
            >
              {{ trans('designer.tutorialPlayback.demonstrate') }}
            </button>
          </div>
        </div>
        <div
          v-if="playback.target.value"
          :key="tutorial.current"
          class="tutorial-guide__focus"
          :style="playback.ringStyle.value"
          aria-hidden="true"
        >
          <span
            class="tutorial-guide__pulse"
            :class="{
              'tutorial-guide__pulse--right':
                tutorial.operation?.action === 'contextmenu',
            }"
          ></span>
          <span class="tutorial-guide__gesture">
            {{
              trans(
                `designer.tutorialPlayback.gesture.${tutorial.operation?.action}`,
              )
            }}
          </span>
        </div>
        <div
          v-if="tutorial.operation?.drawing && playback.target.value"
          class="tutorial-guide__drawing"
          :class="{ 'tutorial-guide__drawing--active': tutorial.executing }"
          :style="playback.drawingStyle.value"
          aria-hidden="true"
        >
          <svg
            class="tutorial-guide__cursor"
            width="24"
            height="28"
            viewBox="0 0 24 28"
          >
            <path
              d="M2 2 21 17 12 18 8 26Z"
              fill="currentColor"
              stroke="white"
              stroke-width="2"
            />
          </svg>
        </div>
        <div
          class="tutorial-guide__transport"
          :class="MENU_KEEP_OPEN_CLASS"
          role="region"
          :aria-label="trans('designer.tutorialPlayback.transportLabel')"
        >
          <strong>
            {{
              tutorial.course
                ? tutorialCourseLabel(tutorial.course.id, 'title')
                : ''
            }}
          </strong>
          <span>
            {{
              trans('designer.tutorialPlayback.progress', {
                current: tutorial.current + 1,
                total: tutorial.operations.length,
              })
            }}
          </span>
          <button @click="playback.togglePlaying()">
            {{
              trans(
                tutorial.playing
                  ? 'designer.tutorialPlayback.pause'
                  : 'designer.tutorialPlayback.play',
              )
            }}
          </button>
          <button
            :disabled="tutorial.executing"
            @click="playback.demonstrate()"
          >
            {{ trans('designer.tutorialPlayback.demonstrate') }}
          </button>
          <select
            :value="tutorial.interval"
            :aria-label="trans('designer.tutorialPlayback.speed')"
            @change="changeSpeed"
          >
            <option :value="2400">
              {{ trans('designer.tutorialPlayback.slow') }}
            </option>
            <option :value="1200">
              {{ trans('designer.tutorialPlayback.normal') }}
            </option>
            <option :value="200">
              {{ trans('designer.tutorialPlayback.fast') }}
            </option>
          </select>
          <button @click="exit">{{ trans('designer.tutorial.exit') }}</button>
        </div>
      </div>
    </teleport>
    <base-dialog
      :visible="tutorial.phase === 'finish'"
      :title="trans('designer.tutorial.resultTitle')"
      :close-on-esc-keydown="false"
      :before-close="() => false"
      :confirm-btn="trans('designer.tutorial.keep')"
      :cancel-btn="trans('designer.tutorial.restore')"
      @confirm="dispatch('tutorial.finish', true)"
      @cancel="dispatch('tutorial.finish', false)"
    >
      <p>{{ trans('designer.tutorial.resultBody') }}</p>
    </base-dialog>
  </div>
</template>

<style>
.tutorial-guide__layer {
  position: absolute;
  inset: 0;
  z-index: 20000;
  overflow: hidden;
  pointer-events: none;
}
.tutorial-guide__popup {
  position: absolute;
  box-sizing: border-box;
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--color-edge);
  border-radius: 8px;
  box-shadow: 0 4px 24px #0003;
  background: var(--color-panel);
  color: var(--color-ink);
  font-size: 13px;
  pointer-events: auto;
}
.tutorial-guide__popup-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.tutorial-guide__popup-actions button {
  padding: 6px 12px;
  border: 1px solid var(--color-edge);
  border-radius: 4px;
  background: var(--color-panel-2);
  cursor: pointer;
}
.tutorial-guide__popup-actions .tutorial-guide__primary {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: white;
}
.tutorial-guide__popup-actions button:disabled {
  opacity: 0.5;
  cursor: wait;
}

.tutorial-guide__intro {
  margin-bottom: 16px;
  color: var(--color-ink-dim);
  line-height: 1.8;
}
.tutorial-guide__list {
  display: grid;
  gap: 12px;
}
.tutorial-guide__course {
  display: grid;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  text-align: left;
}
.tutorial-guide__course:hover {
  border-color: var(--color-accent);
  background: var(--color-panel-2);
}
.tutorial-guide__course span,
.tutorial-guide__course small {
  color: var(--color-ink-dim);
}
.tutorial-guide__body {
  margin: 0;
  line-height: 1.8;
}
.tutorial-guide__focus {
  position: absolute;
  pointer-events: none;
}
.tutorial-guide__focus::before {
  content: '';
  position: absolute;
  inset: -6px;
  box-sizing: border-box;
  border: 2px solid #2563eb;
  border-radius: var(--td-radius-default);
}
.tutorial-guide__pulse {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 32px;
  height: 32px;
  border: 3px solid #2563eb;
  border-radius: 50%;
  background: #2563eb26;
  animation: tutorial-guide-pulse 1.4s ease-out infinite;
}
.tutorial-guide__pulse--right {
  border-color: #ea580c;
  background: #ea580c26;
}
.tutorial-guide__gesture {
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  padding: 3px 8px;
  border-radius: 4px;
  background: #1d4ed8;
  color: white;
  white-space: nowrap;
  font-size: 12px;
}
.tutorial-guide__drawing {
  position: absolute;
  pointer-events: none;
  border: 2px dashed #2563eb;
  background: #2563eb12;
}
.tutorial-guide__cursor {
  position: absolute;
  left: 0;
  top: 0;
  color: #2563eb;
}
.tutorial-guide__drawing--active .tutorial-guide__cursor {
  animation: tutorial-guide-drag 650ms ease-in-out forwards;
}
.tutorial-guide__transport {
  position: absolute;
  pointer-events: auto;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100% - 32px);
  padding: 10px 16px;
  border: 1px solid var(--color-edge);
  border-radius: 10px;
  box-shadow: 0 4px 24px #0003;
  background: var(--color-panel);
  color: var(--color-ink);
  font-size: 12px;
}
.tutorial-guide__transport button,
.tutorial-guide__transport select {
  flex-shrink: 0;
  padding: 6px 10px;
  border: 1px solid var(--color-edge);
  border-radius: 4px;
  background: var(--color-panel-2);
  cursor: pointer;
}
.tutorial-guide__transport button:disabled {
  opacity: 0.5;
  cursor: wait;
}
@keyframes tutorial-guide-pulse {
  from {
    transform: translate(-50%, -50%) scale(0.6);
    opacity: 1;
  }
  to {
    transform: translate(-50%, -50%) scale(1.8);
    opacity: 0;
  }
}
@keyframes tutorial-guide-drag {
  to {
    transform: translate(var(--tutorial-drag-x), var(--tutorial-drag-y));
  }
}
@media (prefers-reduced-motion: reduce) {
  .tutorial-guide__pulse {
    animation: none;
    transform: translate(-50%, -50%);
  }
  .tutorial-guide__drawing--active .tutorial-guide__cursor {
    animation-duration: 1ms;
  }
}
@media (max-width: 800px) {
  .tutorial-guide__transport {
    flex-wrap: wrap;
    justify-content: center;
    width: max-content;
  }
  .tutorial-guide__transport strong {
    display: none;
  }
}
</style>

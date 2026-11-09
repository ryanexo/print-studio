<script setup lang="ts">
import type { PopupInstanceFunctions, PopupProps } from 'tdesign-vue-next'

import { useElementBounding, useWindowSize } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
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
const popup = ref<PopupInstanceFunctions>()
const transport = ref<HTMLElement>()
const transportBounds = useElementBounding(transport)
const viewport = useWindowSize()
const playback = useTutorialPlayback(
  ctx,
  () => host.value?.closest<HTMLElement>('[data-designer-shell]') ?? undefined,
)
const popupOptions = computed(() => {
  const padding = {
    bottom: transport.value
      ? viewport.height.value - transportBounds.top.value + 12
      : 12,
    left: 12,
    right: 12,
    top: 12,
  }
  return {
    modifiers: [
      { name: 'flip', options: { padding } },
      {
        name: 'preventOverflow',
        options: { altAxis: true, padding, tether: false },
      },
    ],
    strategy: 'fixed',
  }
})
const stepOptions = computed(() => {
  return tutorial.operations.map((step, index) => {
    return {
      label: trans('designer.tutorialPlayback.stepOption', {
        description: step.body,
        number: index + 1,
        title: step.title,
      }),
      value: index,
    }
  })
})
const speedOptions = computed(() => {
  return [
    { label: trans('designer.tutorialPlayback.slow'), value: 2400 },
    { label: trans('designer.tutorialPlayback.normal'), value: 1200 },
    { label: trans('designer.tutorialPlayback.fast'), value: 200 },
  ]
})
const selectPopupProps: PopupProps = {
  attach: '.tutorial-guide__transport',
  zIndex: 20004,
}
const stepPopupProps: PopupProps = {
  ...selectPopupProps,
  overlayInnerClassName: 'tutorial-guide__step-options',
  overlayInnerStyle: {
    maxWidth: 'calc(100vw - 48px)',
    width: '360px',
  },
}

function dispatch(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

function exit(): void {
  dispatch('tutorial.exit')
}

function changeSpeed(value: unknown): void {
  if (typeof value === 'number') {
    tutorial.setInterval(value)
  }
}

function changeStep(value: unknown): void {
  if (typeof value === 'number') {
    void playback.seek(value)
  }
}

watch(
  [playback.ringStyle, popupOptions, () => playback.target.value],
  async () => {
    await nextTick()
    void popup.value?.getPopper?.()?.setOptions({
      modifiers: popupOptions.value.modifiers,
    })
    popup.value?.update?.()
  },
  { flush: 'post' },
)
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
    <t-popup
      v-if="
        tutorial.phase === 'running' &&
        tutorial.transition !== 'seeking' &&
        playback.target.value
      "
      :key="tutorial.current"
      ref="popup"
      :visible="true"
      trigger-element=".tutorial-guide__focus"
      placement="bottom-left"
      :overlay-class-name="['tutorial-guide__popup', MENU_KEEP_OPEN_CLASS]"
      :popper-options="popupOptions"
      :z-index="20003"
    >
      <template #content>
        <div
          class="tutorial-guide__content"
          @keydown.stop
          @keypress.stop
          @keyup.stop
        >
          <strong>{{ tutorial.operation?.title }}</strong>
          <p>{{ tutorial.operation?.body }}</p>
          <div class="tutorial-guide__actions">
            <t-button variant="text" @click="exit">
              {{ trans('designer.tutorial.exit') }}
            </t-button>
            <t-button
              variant="outline"
              :aria-pressed="tutorial.playing"
              :loading="tutorial.transition === 'stopping'"
              :disabled="tutorial.transition !== 'idle'"
              @click="playback.togglePlaying()"
            >
              {{
                trans(
                  tutorial.playing
                    ? 'designer.tutorialPlayback.pause'
                    : 'designer.tutorialPlayback.play',
                )
              }}
            </t-button>
            <t-button
              variant="outline"
              :disabled="
                tutorial.current === 0 || tutorial.transition !== 'idle'
              "
              @click="playback.previous()"
            >
              {{ trans('designer.tutorialPlayback.previous') }}
            </t-button>
            <t-button
              :loading="tutorial.executing || tutorial.transition !== 'idle'"
              @click="playback.demonstrate()"
            >
              {{ trans('designer.tutorialPlayback.demonstrate') }}
            </t-button>
          </div>
        </div>
      </template>
    </t-popup>
    <teleport to="body">
      <template v-if="tutorial.phase === 'running'">
        <div
          class="tutorial-guide__shield"
          :class="MENU_KEEP_OPEN_CLASS"
          aria-hidden="true"
        ></div>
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
                `designer.tutorialPlayback.${tutorial.operation?.action}Gesture`,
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
          ref="transport"
          class="tutorial-guide__transport"
          :class="MENU_KEEP_OPEN_CLASS"
          role="region"
          :aria-busy="tutorial.executing || tutorial.transition !== 'idle'"
          :aria-label="trans('designer.tutorialPlayback.transportLabel')"
          @keydown.stop
          @keypress.stop
          @keyup.stop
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
          <t-loading :loading="tutorial.transition === 'seeking'" size="small">
            <t-select
              class="tutorial-guide__step-select"
              :value="tutorial.current"
              :options="stepOptions"
              :popup-props="stepPopupProps"
              :disabled="tutorial.transition === 'seeking'"
              :aria-label="trans('designer.tutorialPlayback.jumpToStep')"
              @focus="playback.pause()"
              @change="changeStep"
            />
          </t-loading>
          <t-button
            variant="outline"
            :aria-pressed="tutorial.playing"
            :loading="tutorial.transition === 'stopping'"
            :disabled="tutorial.transition === 'seeking'"
            @click="playback.togglePlaying()"
          >
            {{
              trans(
                tutorial.playing
                  ? 'designer.tutorialPlayback.pause'
                  : 'designer.tutorialPlayback.play',
              )
            }}
          </t-button>
          <t-button
            variant="outline"
            :disabled="tutorial.current === 0 || tutorial.transition !== 'idle'"
            @click="playback.previous()"
          >
            {{ trans('designer.tutorialPlayback.previous') }}
          </t-button>
          <t-button
            variant="outline"
            :loading="tutorial.executing || tutorial.transition !== 'idle'"
            @click="playback.demonstrate()"
          >
            {{ trans('designer.tutorialPlayback.demonstrate') }}
          </t-button>
          <t-select
            class="tutorial-guide__speed-select"
            :value="tutorial.interval"
            :options="speedOptions"
            :popup-props="selectPopupProps"
            :aria-label="trans('designer.tutorialPlayback.speed')"
            @change="changeSpeed"
          />
          <button @click="exit">{{ trans('designer.tutorial.exit') }}</button>
        </div>
      </template>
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
.tutorial-guide__popup {
  --td-font-title-small: 13px / 22px var(--td-font-family);
  --td-font-body-small: 13px / 20px var(--td-font-family);
  --td-font-body-medium: 13px / 20px var(--td-font-family);
  --td-comp-size-m: 32px;
}

.tutorial-guide__step-options .t-select-option {
  height: auto;
  min-height: var(--td-comp-size-m);
}
.tutorial-guide__step-options .t-select-option > span {
  white-space: normal;
  overflow-wrap: anywhere;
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
.tutorial-guide__content {
  width: 440px;
  max-width: calc(100vw - 48px);
  padding: 12px;
  font-size: 13px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
.tutorial-guide__content p {
  margin: 8px 0 16px;
}
.tutorial-guide__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.tutorial-guide__shield {
  position: fixed;
  inset: 0;
  z-index: 19999;
  touch-action: none;
}
.tutorial-guide__focus {
  position: fixed;
  z-index: 20000;
  pointer-events: none;
}
.tutorial-guide__focus::before {
  content: '';
  position: absolute;
  inset: -6px;
  box-sizing: border-box;
  border: 2px solid var(--color-accent);
  border-radius: var(--td-radius-default);
}
.tutorial-guide__pulse {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 32px;
  height: 32px;
  border: 3px solid var(--color-accent);
  border-radius: 50%;
  background: color-mix(in oklab, var(--color-accent) 15%, transparent);
  animation: tutorial-guide-pulse 1.4s ease-out infinite;
}
.tutorial-guide__pulse--right {
  border-color: var(--color-danger);
  background: color-mix(in oklab, var(--color-danger) 15%, transparent);
}
.tutorial-guide__gesture {
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--color-accent);
  color: var(--td-text-color-anti);
  white-space: nowrap;
  font-size: 12px;
}
.tutorial-guide__drawing {
  position: fixed;
  z-index: 20000;
  pointer-events: none;
  border: 2px dashed var(--color-accent);
  background: color-mix(in oklab, var(--color-accent) 7%, transparent);
}
.tutorial-guide__cursor {
  position: absolute;
  left: 0;
  top: 0;
  color: var(--color-accent);
}
.tutorial-guide__drawing--active .tutorial-guide__cursor {
  animation: tutorial-guide-drag 650ms ease-in-out forwards;
}
.tutorial-guide__transport {
  position: fixed;
  z-index: 20002;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 12px;
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 10px 16px;
  border: 1px solid var(--color-edge);
  border-radius: 8px;
  box-shadow: 0 4px 24px #0003;
  background: var(--color-panel);
  color: var(--color-ink);
  font-size: 12px;
}
.tutorial-guide__transport .tutorial-guide__step-select {
  width: 220px;
  max-width: 100%;
  min-width: 0;
  text-overflow: ellipsis;
}
.tutorial-guide__transport .tutorial-guide__speed-select {
  width: 100px;
  flex-shrink: 0;
}
.tutorial-guide__transport button {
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

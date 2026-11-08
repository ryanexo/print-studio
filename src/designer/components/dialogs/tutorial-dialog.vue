<script setup lang="ts">
import type { GuideStep } from 'tdesign-vue-next'

import { computed, h, nextTick, ref, watch } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import {
  builtinTutorials,
  tutorialCourseLabel,
  tutorialSteps,
} from '@/designer/tutorials/builtins'
import { trans } from '@/locales/runtime'

const ctx = useEditorContext()
const store = ctx.store()
const tutorial = store.tutorial
const host = ref<HTMLElement>()
const ready = ref(false)
const steps = computed<GuideStep[]>(() =>
  tutorialSteps.map((step) => {
    return {
      body: () =>
        h('div', { class: 'tutorial-guide__body' }, [
          h(
            'p',
            trans(
              `designer.tutorial.steps${step.id[0].toUpperCase()}${step.id.slice(1)}Body`,
              {
                height: tutorial.course?.height,
                width: tutorial.course?.width,
              },
            ),
          ),
          ...(step.id === 'preview'
            ? [
                h(
                  'button',
                  {
                    class: 'tutorial-guide__preview',
                    onClick: openPreview,
                    type: 'button',
                  },
                  trans('designer.tutorial.openPreview'),
                ),
              ]
            : []),
        ]),
      element: () => {
        const root = host.value?.closest('[data-designer-shell]')
        return (
          root?.querySelector(`[data-tutorial="${step.target}"]`) ??
          host.value ??
          document.body
        )
      },
      mode: 'dialog',
      placement: 'center',
      showOverlay: true,
      title: trans(
        `designer.tutorial.steps${step.id[0].toUpperCase()}${step.id.slice(1)}Title`,
      ),
    }
  }),
)

function dispatch(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

function advance(current: number): void {
  if (current > tutorial.current) {
    dispatch('tutorial.next')
  }
}

function exit(): void {
  dispatch('tutorial.exit')
}

function openPreview(): void {
  dispatch('export.preview')
}

watch(
  () => [tutorial.phase, tutorial.current],
  async () => {
    ready.value = false
    await nextTick()
    if (tutorial.phase === 'running') {
      await ctx.commands.dispatch('view.zoomFit')
      ready.value = true
    }
  },
  { immediate: true },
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
                count: tutorialSteps.length,
              })
            }}
          </small>
        </button>
      </div>
    </base-dialog>
    <t-guide
      v-if="
        ready && tutorial.phase === 'running' && !store.ui.activeDialog.name
      "
      :current="tutorial.current"
      :steps="steps"
      :hide-prev="true"
      :next-button-props="{ content: trans('designer.tutorial.next') }"
      :finish-button-props="{ content: trans('designer.tutorial.finish') }"
      :skip-button-props="{ content: trans('designer.tutorial.exit') }"
      @change="advance"
      @finish="exit"
      @skip="exit"
    />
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
  max-width: 440px;
  line-height: 1.8;
}
.tutorial-guide__preview {
  margin-top: 12px;
  color: var(--color-accent);
  text-decoration: underline;
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const name = ref('')
const background = computed(() => {
  return (
    store.template.editingTemplate?.background ??
    store.template.editingPage?.background ??
    '#ffffff'
  )
})
const baseTemplateOptions = computed(() => {
  return [
    { label: trans('designer.templateBanner.noTemplateLabel'), value: '' },
    ...store.template.list
      .filter((template) => {
        return template.id !== store.template.editingId
      })
      .map((template) => {
        return { label: template.name, value: template.id }
      }),
  ]
})

function openPageSettings(): void {
  void ctx.commands.dispatch('template.pageSetup')
}

function rename(): void {
  const id = store.template.editingId
  if (id && name.value.trim()) {
    ctx.commands.invoke('template.rename', id, name.value)
  }
}

function updateBackground(event: Event): void {
  const id = store.template.editingId
  if (id) {
    ctx.commands.invoke('template.update', id, {
      background: (event.target as HTMLInputElement).value,
    })
  }
}

function resetBackground(): void {
  const id = store.template.editingId
  if (id) {
    ctx.commands.invoke('template.update', id, { background: '' })
  }
}

function updateFacingPages(value: boolean): void {
  const id = store.template.editingId
  if (id) {
    ctx.commands.invoke('template.update', id, { facingPages: value })
  }
}

function updateBaseTemplate(value: unknown): void {
  const id = store.template.editingId
  if (id && typeof value === 'string') {
    ctx.commands.invoke('template.update', id, { baseTemplateId: value })
  }
}

watch(
  () => {
    return store.template.editingTemplate?.name ?? ''
  },
  (value) => {
    name.value = value
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex w-full items-center gap-3">
    <icon name="template" class="h-4 w-4 shrink-0 text-accent" />
    <span class="shrink-0 text-[11px] text-ink-dim">
      {{ trans('designer.templateBanner.editingLabel') }}
    </span>
    <div class="min-w-0 flex-1">
      <t-input
        v-model="name"
        data-tutorial-control="template-name"
        size="small"
        :aria-label="trans('designer.templateBanner.nameLabel')"
        @blur="rename"
        @enter="rename"
      />
    </div>
    <t-button
      data-tutorial-control="template-settings"
      size="small"
      variant="outline"
      @click="openPageSettings"
    >
      <template #icon>
        <icon name="sliders" class="h-3.5 w-3.5" />
      </template>
      {{ trans('designer.pageView.pageSettingsLabel') }}
    </t-button>
    <t-button
      data-tutorial-control="template-done"
      size="small"
      theme="primary"
      variant="base"
      @click="ctx.commands.dispatch('template.exitEdit')"
    >
      <template #icon><icon name="check" class="h-3.5 w-3.5" /></template>
      {{ trans('designer.templateBanner.doneButton') }}
    </t-button>
  </div>
  <div class="flex w-full flex-wrap items-center gap-x-3 gap-y-2">
    <label
      class="flex shrink-0 items-center gap-1 text-[11px] text-ink-dim"
      :title="trans('designer.templateBanner.backgroundHint')"
    >
      {{ trans('designer.templateBanner.backgroundLabel') }}
      <input
        type="color"
        class="h-5 w-7 cursor-pointer border border-edge bg-transparent p-0"
        :value="background"
        :aria-label="trans('designer.templateBanner.backgroundLabel')"
        @input="updateBackground"
      />
    </label>
    <t-button
      size="small"
      variant="text"
      :title="trans('designer.templateBanner.resetBackgroundTitle')"
      @click="resetBackground"
    >
      <template #icon><icon name="undo" class="h-3.5 w-3.5" /></template>
      {{ trans('designer.templateBanner.resetBackgroundLabel') }}
    </t-button>
    <t-checkbox
      v-if="!store.template.editingTemplate?.owner"
      data-tutorial-control="facing-pages"
      :checked="store.template.editingTemplate?.facingPages === true"
      @change="updateFacingPages(Boolean($event))"
    >
      {{ trans('designer.templateBanner.facingPages') }}
    </t-checkbox>
    <label class="flex shrink-0 items-center gap-1 text-[11px] text-ink-dim">
      {{ trans('designer.templateBanner.baseTemplateLabel') }}
      <div class="w-32 shrink-0">
        <t-select
          size="small"
          :value="store.template.editingTemplate?.baseTemplateId ?? ''"
          :options="baseTemplateOptions"
          :aria-label="trans('designer.templateBanner.baseTemplateLabel')"
          @change="updateBaseTemplate"
        />
      </div>
    </label>
  </div>
</template>

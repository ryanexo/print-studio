<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { resolveTemplateBackground } from '../../../core/document-model'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import FieldColor from '../fields/field-color.vue'
import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const name = ref('')
const background = computed<string>({
  get() {
    const pageId = store.template.editingPage?.id
    const template = pageId
      ? store.template.resolveEditingPage(pageId)
      : undefined
    return template ? resolveTemplateBackground(template) : '#ffffff'
  },
  set(value) {
    const id = store.template.editingId
    if (id) {
      ctx.commands.invoke(
        'template.update',
        id,
        { background: value },
        { transient: true },
      )
    }
  },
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

function commitBackground(): void {
  store.history.commit()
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
    <span class="shrink-0 text-compact text-ink-dim">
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
    <div
      class="flex shrink-0 items-center gap-1 text-compact text-ink-dim"
      :title="trans('designer.templateBanner.backgroundHint')"
    >
      {{ trans('designer.templateBanner.backgroundLabel') }}
      <field-color
        v-model="background"
        :reset-value="''"
        @commit="commitBackground"
      />
    </div>
    <t-checkbox
      v-if="!store.template.editingTemplate?.owner"
      data-tutorial-control="facing-pages"
      :checked="store.template.editingTemplate?.facingPages === true"
      @change="updateFacingPages(Boolean($event))"
    >
      {{ trans('designer.templateBanner.facingPages') }}
    </t-checkbox>
    <label class="flex shrink-0 items-center gap-1 text-compact text-ink-dim">
      {{ trans('designer.templateBanner.baseTemplateLabel') }}
      <div class="w-32 shrink-0">
        <popup-layer-select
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

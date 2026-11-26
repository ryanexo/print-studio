<script setup lang="ts">
import { Surface } from '@printstack/ui/components'
import { provide, toRef, useId } from 'vue'

import { trans } from '@/renderer/locales/runtime'

import ClientHeading from '../client-heading.vue'
import ClientIcon from '../client-icon.vue'
import { settingsLayoutKey } from './settings-layout'

/** 带标题、正文和可关闭错误提示的设置区块。 */
const props = withDefaults(
  defineProps<{
    description?: string
    divided?: boolean
    error?: string
    layout?: 'inline' | 'stacked'
    title: string
  }>(),
  { description: '', divided: true, error: '', layout: 'inline' },
)
const emit = defineEmits<{ dismissError: [] }>()
const titleId = useId()
provide(settingsLayoutKey, toRef(props, 'layout'))
</script>

<template>
  <section
    class="grid min-w-0 gap-3"
    data-component="settings-section"
    :aria-labelledby="titleId"
  >
    <client-heading
      :title="title"
      :title-id="titleId"
      :description="description"
    >
      <slot name="actions" />
    </client-heading>
    <surface class="@container rounded-desktop !border border-edge !bg-panel">
      <div v-if="error" class="border-b border-edge px-4 py-3">
        <t-alert
          class="!items-center"
          role="alert"
          theme="error"
          @close="emit('dismissError')"
        >
          {{ error }}
          <template #close-btn>
            <t-button
              shape="circle"
              variant="text"
              :aria-label="trans('client.configuration.dismissError')"
            >
              <template #icon>
                <client-icon class="size-4" name="close" />
              </template>
            </t-button>
          </template>
        </t-alert>
      </div>
      <div
        :class="{ 'divide-y divide-edge': divided }"
        data-component="settings-card-content"
      >
        <slot />
      </div>
    </surface>
  </section>
</template>

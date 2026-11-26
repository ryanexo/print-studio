<script setup lang="ts">
import { Surface } from '@printstack/ui/components'
import { useId } from 'vue'

import ClientHeading from '../client-heading.vue'

/** 标题与边框内容组成的设置区块；通过插槽组合标题操作和任意正文。 */
withDefaults(
  defineProps<{ description?: string; divided?: boolean; title: string }>(),
  { description: '', divided: true },
)
const titleId = useId()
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
      <div
        :class="{ 'divide-y divide-edge': divided }"
        data-component="settings-card-rows"
      >
        <slot />
      </div>
    </surface>
  </section>
</template>

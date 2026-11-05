<script setup lang="ts">
import type { AlignMode } from '@/designer/stores/types'

import { useEditorContext } from '@/designer/context/editor-context'

import IconButton from './icon-button.vue'

const { commands } = useEditorContext()

const items: { icon: string; label: string; mode: AlignMode }[] = [
  { icon: 'align-left', label: '左对齐', mode: 'left' },
  { icon: 'align-hcenter', label: '水平居中', mode: 'hcenter' },
  { icon: 'align-right', label: '右对齐', mode: 'right' },
  { icon: 'align-top', label: '顶对齐', mode: 'top' },
  { icon: 'align-vcenter', label: '垂直居中', mode: 'vcenter' },
  { icon: 'align-bottom', label: '底对齐', mode: 'bottom' },
]
</script>

<template>
  <div class="grid shrink-0 grid-cols-6 gap-1 px-3 pb-2">
    <icon-button
      v-for="item in items"
      :key="item.mode"
      :icon="item.icon"
      :label="item.label"
      class="justify-self-center"
      @click="commands.execute(`element.align.${item.mode}`)"
    />
  </div>
</template>

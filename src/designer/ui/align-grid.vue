<template>
  <div class="grid shrink-0 grid-cols-6 gap-1 px-3 pb-2">
    <icon-button
      v-for="item in items"
      :key="item.mode"
      :icon="item.icon"
      :label="item.label"
      class="justify-self-center"
      @click="store.alignSelection(item.mode)"
    />
  </div>
</template>

<script setup lang="ts">
import type { AlignMode } from '@/designer/stores/editor-store'

import { useEditorStore } from '@/designer/stores/editor-store'

import IconButton from './icon-button.vue'

const store = useEditorStore()

const items: { icon: string; label: string; mode: AlignMode }[] = [
  { icon: 'align-left', label: '左对齐', mode: 'left' },
  { icon: 'align-hcenter', label: '水平居中', mode: 'hcenter' },
  { icon: 'align-right', label: '右对齐', mode: 'right' },
  { icon: 'align-top', label: '顶对齐', mode: 'top' },
  { icon: 'align-vcenter', label: '垂直居中', mode: 'vcenter' },
  { icon: 'align-bottom', label: '底对齐', mode: 'bottom' },
]
</script>

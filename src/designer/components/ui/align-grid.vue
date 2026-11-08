<script setup lang="ts">
import type { AlignMode } from '@/designer/stores/types'

import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import IconButton from './icon-button.vue'

const { commands } = useEditorContext()

const items: { icon: string; labelKey: string; mode: AlignMode }[] = [
  {
    icon: 'align-left',
    labelKey: 'designer.alignGrid.alignLeftLabel',
    mode: 'left',
  },
  {
    icon: 'align-hcenter',
    labelKey: 'designer.alignGrid.alignCenterLabel',
    mode: 'hcenter',
  },
  {
    icon: 'align-right',
    labelKey: 'designer.alignGrid.alignRightLabel',
    mode: 'right',
  },
  {
    icon: 'align-top',
    labelKey: 'designer.alignGrid.alignTopLabel',
    mode: 'top',
  },
  {
    icon: 'align-vcenter',
    labelKey: 'designer.alignGrid.alignMiddleLabel',
    mode: 'vcenter',
  },
  {
    icon: 'align-bottom',
    labelKey: 'designer.alignGrid.alignBottomLabel',
    mode: 'bottom',
  },
]
</script>

<template>
  <!-- 内边距由外层 form-block 内容容器统一提供 -->
  <div class="grid shrink-0 grid-cols-6 gap-1">
    <icon-button
      v-for="item in items"
      :key="item.mode"
      :icon="item.icon"
      :label="trans(item.labelKey)"
      class="justify-self-center"
      @click="commands.dispatch(`element.align.${item.mode}`)"
    />
  </div>
</template>

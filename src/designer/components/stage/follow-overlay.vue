<script setup lang="ts">
import { computed } from 'vue'

import type { PageNode } from '@/core/types'

import { getLayoutBounds } from '@/core/flow-expand'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'

const props = defineProps<{ page: PageNode; pxPerMm: number }>()
const ctx = useEditorContext()
const blocks = computed(() => {
  return ctx
    .store()
    .followBlock.getByPage(props.page.id)
    .map((block) => {
      return {
        block,
        bounds: getLayoutBounds(
          props.page.elements.filter((node) =>
            block.elementIds.includes(node.id),
          ),
        ),
      }
    })
})

function edit(id: string): void {
  void ctx.commands.execute('data.editFollow', id)
}
</script>

<template>
  <template v-for="{ block, bounds } in blocks" :key="block.id">
    <div
      v-if="bounds"
      class="follow-overlay__bounds pointer-events-none absolute z-canvas-repeat border border-dashed border-emerald-600/60"
      :style="{
        left: `${bounds.x * pxPerMm}px`,
        top: `${bounds.y * pxPerMm}px`,
        width: `${bounds.width * pxPerMm}px`,
        height: `${bounds.height * pxPerMm}px`,
      }"
    ></div>
    <button
      v-if="bounds"
      type="button"
      class="follow-overlay__badge absolute z-canvas-repeat-label flex h-[18px] max-w-[180px] items-center gap-1 rounded-sm bg-emerald-700 px-1.5 text-[10px] text-white"
      :style="{
        left: `${bounds.x * pxPerMm}px`,
        top: `${bounds.y * pxPerMm - 20}px`,
      }"
      :title="trans('designer.followBlock.settingsTitle')"
      @pointerdown.stop
      @click.stop="edit(block.id)"
    >
      <icon name="link" class="h-3 w-3 shrink-0" />
      <span class="truncate">{{ block.name }}</span>
    </button>
  </template>
</template>

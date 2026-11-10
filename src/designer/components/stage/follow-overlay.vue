<script setup lang="ts">
import { computed } from 'vue'

import type { FollowBlock, PageNode } from '@/core/types'

import { resolveLayoutTarget } from '@/core/follow-block'
import { getLayoutBounds } from '@/core/follow-layout'
import { PX_PER_MM } from '@/core/units'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginMoveDrag } from '@/designer/interactions/move'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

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

function targetNodes(block: FollowBlock) {
  const target = resolveLayoutTarget(
    ctx.store().document.data,
    block.pageId,
    block.target,
  )
  const ids = new Set(target?.elementIds ?? [])
  return props.page.elements.filter((node) => ids.has(node.id))
}

function targetName(block: FollowBlock): string {
  const target = resolveLayoutTarget(
    ctx.store().document.data,
    block.pageId,
    block.target,
  )
  return target?.name ?? trans('designer.followBlock.missingTarget')
}

function isSelected(block: FollowBlock): boolean {
  return block.elementIds.some((id) => ctx.store().selection.has(id))
}

function moveGroup(event: PointerEvent, block: FollowBlock): void {
  if (event.button !== 0 || ctx.store().view.activeTool !== 'select') {
    return
  }
  const store = ctx.store()
  if (store.element.getMany(block.elementIds).some((node) => node.locked)) {
    return
  }
  store.scope.activate(props.page.id)
  store.selection.set([...block.elementIds])
  const firstId = block.elementIds[0]
  if (firstId) {
    beginMoveDrag(store, event, firstId, props.page)
  }
}

function edit(id: string): void {
  void ctx.commands.dispatch('data.editFollow', id)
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
    <div
      v-for="node in isSelected(block) ? targetNodes(block) : []"
      :key="node.id"
      class="pointer-events-none absolute z-canvas-repeat outline outline-2 outline-amber-500"
      :style="{
        left: `${node.x * pxPerMm}px`,
        top: `${node.y * pxPerMm}px`,
        width: `${node.width * pxPerMm}px`,
        height: `${node.height * pxPerMm}px`,
        transform: `rotate(${node.rotation}deg)`,
      }"
    ></div>
    <div
      v-if="bounds"
      class="follow-overlay__badge cursor-move absolute z-canvas-repeat-label flex h-[18px] max-w-[360px] items-center gap-1 rounded-sm bg-emerald-700 px-1.5 text-[10px] text-white"
      :style="{
        left: `${bounds.x * pxPerMm}px`,
        top: `${bounds.y * pxPerMm - 2 * (pxPerMm / PX_PER_MM)}px`,
        transform: `scale(${pxPerMm / PX_PER_MM}) translateY(-100%)`,
        transformOrigin: 'top left',
      }"
      :title="`${block.name} · ${trans('designer.followBlock.targetBadge', { name: targetName(block) })} — ${trans('designer.followBlock.selectGroupTitle')}`"
      @pointerdown.stop="moveGroup($event, block)"
      @click.stop
    >
      <icon name="link" class="h-3 w-3 shrink-0" />
      <span class="min-w-0 truncate whitespace-nowrap">
        {{
          trans('designer.followBlock.groupBadge', {
            group: block.name,
            target: targetName(block),
          })
        }}
      </span>
      <button
        type="button"
        class="flex shrink-0 items-center justify-center leading-none"
        :aria-label="trans('designer.followBlock.settingsTitle')"
        :title="trans('designer.followBlock.settingsTitle')"
        @pointerdown.stop
        @click.stop="edit(block.id)"
      >
        <icon name="sliders" class="h-3 w-3" />
      </button>
    </div>
  </template>
</template>

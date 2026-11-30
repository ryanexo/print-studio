<script setup lang="ts">
import type { FollowBlock, PageNode } from '../../../core/types'
import type { ContextMenuItem } from '../../commands/menu-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { resolveLayoutTarget } from '../../../core/follow-block'
import { getLayoutBounds } from '../../../core/layout-bounds'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { useEditorContext } from '../../context/editor-context'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import { beginMoveDrag } from '../../interactions/move'
import Icon from '../ui/icon.vue'
import { blockBadgeStyle } from './block-badge-style'

const bem = useClassPrefix()

const props = defineProps<{ page: PageNode; pxPerMm: number }>()
const ctx = useEditorContext()
const blocks = useElementRegistryQuery((elements) => {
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
          elements,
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

function createGroupMenuItems(block: FollowBlock): ContextMenuItem[] {
  function execute(id: string, ...args: unknown[]) {
    void ctx.commands.dispatch(id, ...args)
  }

  return commandMenuItems(
    ctx.commands,
    [
      {
        args: [block.id],
        id: 'data.editFollow',
        label: trans('designer.followBlock.groupSettingsTitle'),
      },
      {
        args: [block.id],
        id: 'data.removeFollow',
        label: trans('designer.followBlock.cancelGroupTitle'),
      },
    ],
    execute,
  )
}

function onGroupContextMenu(event: MouseEvent, block: FollowBlock): void {
  event.preventDefault()
  event.stopPropagation()
  ctx
    .store()
    .ui.openContextMenu(
      event.clientX,
      event.clientY,
      createGroupMenuItems(block),
    )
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
    beginMoveDrag(store, event, firstId, props.page, { selectKeyObject: false })
  }
}
</script>

<template>
  <template v-for="{ block, bounds } in blocks" :key="block.id">
    <div
      v-if="bounds"
      class="pointer-events-none absolute border-dashed"
      :class="[
        bem('follow-overlay__bounds'),
        isSelected(block)
          ? 'z-canvas-selection-member border-2 border-accent'
          : 'z-canvas-repeat border border-follow/60',
      ]"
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
      class="pointer-events-none absolute z-canvas-repeat outline outline-2 outline-warning"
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
      class="cursor-move absolute z-canvas-repeat-label flex h-4.5 max-w-90 items-center gap-1 rounded-sm bg-follow px-1.5 text-caption text-on-follow"
      :class="bem('follow-overlay__badge')"
      :style="blockBadgeStyle(bounds, pxPerMm)"
      :title="`${block.name} · ${trans('designer.followBlock.targetBadge', { name: targetName(block) })} — ${trans('designer.followBlock.selectGroupTitle')}`"
      @pointerdown.stop="moveGroup($event, block)"
      @click.stop
      @contextmenu.stop.prevent="onGroupContextMenu($event, block)"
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
    </div>
  </template>
</template>

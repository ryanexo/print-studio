<script setup lang="ts">
import type { Rect } from '../../../core/geometry'
import type { FollowBlock, PageNode } from '../../../core/types'
import type { ContextMenuItem } from '../../commands/menu-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  layoutTargetKey,
  resolveLayoutTarget,
} from '../../../core/follow-block'
import { layerGroupKey } from '../../../core/layer-groups'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { useEditorContext } from '../../context/editor-context'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import { beginMoveDrag } from '../../interactions/move'
import {
  getFollowBlockGeometry,
  getVisibleTargetBounds,
} from '../../services/follow-overflow'
import Icon from '../ui/icon.vue'
import { blockBadgeStyle } from './block-badge-style'
import FollowOverflowBadge from './follow-overflow-badge.vue'

const bem = useClassPrefix()

const props = defineProps<{ page: PageNode; pxPerMm: number }>()
const ctx = useEditorContext()
const blocks = useElementRegistryQuery((elements) => {
  return ctx
    .store()
    .followBlock.getByPage(props.page.id)
    .filter(
      (block) =>
        block.visible !== false &&
        (!ctx.store().elementGroup.isolatedIds ||
          block.elementIds.some((id) =>
            ctx.store().elementGroup.isolatedIds?.has(id),
          )),
    )
    .map((block) => {
      const target = resolveLayoutTarget(
        ctx.store().document.data,
        block.pageId,
        block.target,
      )
      const targetIds = new Set(target?.elementIds ?? [])
      return {
        block,
        ...getFollowBlockGeometry(props.page, block, elements),
        targetName: target?.name ?? trans('designer.followBlock.missingTarget'),
        targetNodes: props.page.elements.filter(
          (node) =>
            targetIds.has(node.id) && ctx.store().selection.isVisible(node),
        ),
      }
    })
})
const overflowTargets = useElementRegistryQuery((elements) => {
  const targets = new Map<
    string,
    { blocks: FollowBlock[]; bounds: Rect; name: string }
  >()
  const hiddenTargets = new Set<string>()
  for (const { block, overflow, targetName, targetNodes } of blocks.value) {
    if (!overflow) {
      continue
    }
    const key = layoutTargetKey(block.target)
    if (hiddenTargets.has(key)) {
      continue
    }
    const entry = targets.get(key)
    if (entry) {
      entry.blocks.push(block)
      continue
    }
    const bounds = getVisibleTargetBounds(targetNodes, props.page, elements)
    if (bounds) {
      targets.set(key, { blocks: [block], bounds, name: targetName })
    } else {
      hiddenTargets.add(key)
    }
  }
  return [...targets.entries()]
})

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
  if (store.element.getMany(block.elementIds).some(store.selection.isLocked)) {
    return
  }
  store.scope.activate(props.page.id)
  store.selection.setTargets([layerGroupKey('followBlock', block.id)])
  const firstId = block.elementIds[0]
  if (firstId) {
    beginMoveDrag(store, event, firstId, props.page, { selectOnClick: false })
  }
}
</script>

<template>
  <template
    v-for="{ block, bounds, targetName, targetNodes } in blocks"
    :key="block.id"
  >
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
      v-for="node in isSelected(block) ? targetNodes : []"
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
      :title="`${block.name} · ${trans('designer.followBlock.targetBadge', { name: targetName })} — ${trans('designer.followBlock.selectGroupTitle')}`"
      @pointerdown.stop="moveGroup($event, block)"
      @click.stop
      @contextmenu.stop.prevent="onGroupContextMenu($event, block)"
    >
      <icon name="link" class="h-3 w-3 shrink-0" />
      <span class="min-w-0 truncate whitespace-nowrap">
        {{
          trans('designer.followBlock.groupBadge', {
            group: block.name,
            target: targetName,
          })
        }}
      </span>
    </div>
  </template>
  <follow-overflow-badge
    v-for="[key, target] in overflowTargets"
    :key="key"
    :blocks="target.blocks"
    :bounds="target.bounds"
    :px-per-mm="pxPerMm"
    :target-name="target.name"
    @group-context-menu="onGroupContextMenu"
  />
</template>

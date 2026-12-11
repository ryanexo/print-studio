<script setup lang="ts">
import { useTemplateRef } from 'vue'

import type { ElementNode } from '../../../core/types'

import { trans } from '../../../locales/runtime'

/**
 * 限高的跟随元素列表；通过默认插槽为每行提供选择或定位操作。
 *
 * @example
 * ```vue
 * <follow-member-list :members="members" />
 * ```
 */
defineProps<{
  emptyMessage?: string
  members: readonly Pick<ElementNode, 'id' | 'name'>[]
}>()

const region = useTemplateRef('region')

function focus(): void {
  region.value?.focus({ preventScroll: true })
}

defineExpose({ focus })
</script>

<template>
  <div
    ref="region"
    data-component="follow-member-list"
    class="max-h-36 min-w-0 overflow-y-auto overscroll-contain rounded border border-edge bg-panel text-xs leading-5"
    role="region"
    tabindex="0"
    :aria-label="trans('designer.followBlock.membersLabel')"
  >
    <ul v-if="members.length" role="list" class="divide-y divide-edge">
      <li v-for="member in members" :key="member.id" class="min-w-0">
        <slot :member="member">
          <span class="block truncate px-2 py-1" :title="member.name">
            {{ member.name }}
          </span>
        </slot>
      </li>
    </ul>
    <p v-else class="px-2 py-2 text-ink-dim">
      {{ emptyMessage ?? trans('designer.followBlock.noMembers') }}
    </p>
  </div>
</template>

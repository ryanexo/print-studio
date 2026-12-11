<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { FollowBlock } from '../../../core/types'
import type { DialogSession } from '../../stores/types'

import { BaseDialog } from '../../../components/base-dialog'
import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { resolveLayoutTarget } from '../../../core/follow-block'
import { trans } from '../../../locales/runtime'
import { useDialogSession } from '../../composables/use-dialog-session'
import { useEditorContext } from '../../context/editor-context'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import { getFollowBlockGeometry } from '../../services/follow-overflow'
import EmptyState from '../ui/empty-state.vue'
import Icon from '../ui/icon.vue'
import FollowMemberPopup from './follow-member-popup.vue'

const bem = useClassPrefix()
const props = defineProps<{ session?: DialogSession }>()
const ctx = useEditorContext()
const store = ctx.store()
const { cancel, isActive, sessionId } = useDialogSession(
  'follow-manager',
  () => props.session,
)
const search = ref('')
const pageId = ref('')
const memberPopupBlockId = ref('')
const pageOptions = computed(() => {
  return [
    { label: trans('designer.repeatManager.allPagesLabel'), value: '' },
    ...store.page.list.map((page) => {
      return { label: page.name, value: page.id }
    }),
  ]
})
const blocks = useElementRegistryQuery((elements) => {
  const query = search.value.trim().toLocaleLowerCase()
  return store.followBlock.list.flatMap((block) => {
    if (pageId.value && block.pageId !== pageId.value) {
      return []
    }
    const members = store.element.getMany(block.elementIds)
    const targetDisplay = resolveTarget(block)
    if (query) {
      const memberNames = members.map((member) => member.name).join('、')
      const description = `${block.name} ${memberNames} ${targetDisplay.kind} ${targetDisplay.name}`
      if (!description.toLocaleLowerCase().includes(query)) {
        return []
      }
    }
    const page = store.page.get(block.pageId)
    return [
      {
        ...block,
        members,
        overflow: page
          ? getFollowBlockGeometry(page, block, elements).overflow
          : false,
        pageName: page?.name,
        targetDisplay,
      },
    ]
  })
})

/** 解析关系卡片的目标名称、类型和用于定位的成员。 */
function resolveTarget(block: FollowBlock) {
  const target = block.target
  const resolvedTarget = resolveLayoutTarget(
    store.document.data,
    block.pageId,
    target,
  )
  const displays = {
    element: { icon: 'select', label: 'designer.followManager.elementTarget' },
    followBlock: { icon: 'link', label: 'designer.followBlock.defaultName' },
    repeatGroup: { icon: 'loop', label: 'designer.followBlock.repeatTarget' },
  } as const
  const { icon, label } = displays[target.kind]
  return {
    elementIds: resolvedTarget?.elementIds,
    icon,
    kind: trans(label),
    name: resolvedTarget?.name ?? trans('designer.followBlock.missingTarget'),
  }
}

function setMemberPopup(blockId: string, open: boolean): void {
  if (open) {
    memberPopupBlockId.value = blockId
  } else if (memberPopupBlockId.value === blockId) {
    memberPopupBlockId.value = ''
  }
}

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

watch([isActive, blocks], ([active, visibleBlocks]) => {
  if (
    !active ||
    !visibleBlocks.some((block) => block.id === memberPopupBlockId.value)
  ) {
    memberPopupBlockId.value = ''
  }
})
</script>

<template>
  <base-dialog
    :visible="isActive"
    :title="trans('designer.followManager.dialogTitle')"
    :width="760"
    :height="540"
    :destroy-on-close="false"
    :body-padding="false"
    @close="cancel()"
  >
    <div class="flex min-h-0 flex-1 flex-col">
      <div
        data-part="follow-manager__filters"
        class="flex shrink-0 flex-wrap gap-3 border-b border-edge bg-panel-2 p-3"
      >
        <div class="min-w-0 grow basis-55">
          <div class="mb-1 text-xs text-ink-dim">
            {{ trans('designer.followManager.searchLabel') }}
          </div>
          <t-input
            v-model="search"
            clearable
            :aria-label="trans('designer.followManager.searchPlaceholder')"
            :placeholder="trans('designer.followManager.searchPlaceholder')"
          />
        </div>
        <div class="w-45 max-w-full shrink-0">
          <div class="mb-1 text-xs text-ink-dim">
            {{ trans('designer.repeatManager.pageLabel') }}
          </div>
          <popup-layer-select
            v-model="pageId"
            :aria-label="trans('designer.repeatManager.pageLabel')"
            :options="pageOptions"
          />
        </div>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto">
        <ul v-if="blocks.length" role="list" class="space-y-2 p-3">
          <li
            v-for="block in blocks"
            :key="block.id"
            data-component="block-manager"
            data-part="follow-manager__card"
            :class="bem('block-manager')"
            class="@container rounded border border-edge bg-panel"
          >
            <div
              class="flex min-w-0 items-center gap-2 border-b border-edge px-3 py-2"
            >
              <div class="min-w-0 flex-1">
                <div class="flex min-w-0 items-center gap-2">
                  <h3 class="truncate text-sm font-medium" :title="block.name">
                    {{ block.name }}
                  </h3>
                  <span
                    v-if="block.overflow"
                    class="shrink-0 rounded-sm bg-warning-surface px-1 text-caption text-warning"
                  >
                    {{ trans('designer.followBlock.overflowLabel') }}
                  </span>
                </div>
                <div class="flex items-center gap-2 text-xs text-ink-dim">
                  <span class="truncate" :title="block.pageName">
                    {{ block.pageName }}
                  </span>
                  <span class="shrink-0">·</span>
                  <span class="shrink-0">
                    {{
                      trans('designer.followManager.gapSummary', {
                        gap: block.gap,
                      })
                    }}
                  </span>
                </div>
              </div>
              <div class="flex shrink-0 gap-1">
                <t-button
                  shape="square"
                  variant="text"
                  :title="trans('designer.repeatManager.locateLabel')"
                  :aria-label="trans('designer.repeatManager.locateLabel')"
                  @click="execute('data.locateFollow', block.id)"
                >
                  <template #icon>
                    <icon name="locate" class="size-4" />
                  </template>
                </t-button>
                <t-button
                  shape="square"
                  variant="text"
                  :title="trans('designer.followBlock.settingsTitle')"
                  :aria-label="trans('designer.followBlock.settingsTitle')"
                  @click="execute('data.editFollow', block.id, sessionId)"
                >
                  <template #icon>
                    <icon name="sliders" class="size-4" />
                  </template>
                </t-button>
              </div>
            </div>
            <div
              class="grid grid-cols-1 items-start gap-2 p-3 @min-[26rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
            >
              <div
                class="flex min-h-(--td-comp-size-m) min-w-0 items-center gap-2 rounded border border-edge px-2 text-xs"
              >
                <icon
                  :name="block.targetDisplay.icon"
                  class="size-4 shrink-0 text-ink-dim"
                />
                <span class="shrink-0 text-ink-dim">
                  {{ trans('designer.followBlock.targetLabel') }}
                </span>
                <button
                  v-if="block.targetDisplay.elementIds"
                  type="button"
                  class="min-w-0 truncate text-left text-accent hover:underline"
                  :title="`${block.targetDisplay.kind} · ${block.targetDisplay.name}`"
                  @click="
                    execute(
                      'data.locateFollowElements',
                      block.pageId,
                      block.targetDisplay.elementIds,
                    )
                  "
                >
                  {{ block.targetDisplay.name }}
                </button>
                <span v-else class="min-w-0 truncate text-ink-dim">
                  {{ block.targetDisplay.name }}
                </span>
                <span
                  class="ml-auto hidden shrink-0 rounded bg-panel-2 px-1 text-caption text-ink-dim @min-[36rem]:block"
                >
                  {{ block.targetDisplay.kind }}
                </span>
              </div>
              <icon
                name="layer-down"
                class="ml-2 size-4 text-ink-dim @min-[26rem]:mt-2 @min-[26rem]:ml-0 @min-[26rem]:-rotate-90"
              />
              <follow-member-popup
                :members="block.members"
                :open="memberPopupBlockId === block.id"
                @update:open="setMemberPopup(block.id, $event)"
                @locate="
                  execute('data.locateFollowElements', block.pageId, [$event])
                "
              />
            </div>
          </li>
        </ul>
        <empty-state
          v-if="blocks.length === 0"
          icon="link"
          :message="
            trans(
              store.followBlock.list.length
                ? 'designer.followManager.noResultsMessage'
                : 'designer.followManager.emptyMessage',
            )
          "
        />
      </div>
    </div>
    <template #footer>
      <span class="mr-auto text-xs text-ink-dim">
        {{
          trans('designer.followManager.countLabel', { count: blocks.length })
        }}
      </span>
      <t-button @click="execute('data.createFollow', sessionId)">
        {{ trans('designer.followBlock.createTitle') }}
      </t-button>
      <t-button variant="outline" @click="cancel()">
        {{ trans('designer.repeatManager.closeButton') }}
      </t-button>
    </template>
  </base-dialog>
</template>

<style scoped src="./block-manager.css"></style>

<script setup lang="ts">
import { computed, ref } from 'vue'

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
    const targetDisplay = resolveTarget(block)
    const members = memberNames(block)
    const description = `${block.name} ${members} ${targetDisplay.kind} ${targetDisplay.name}`
    if (!description.toLocaleLowerCase().includes(query)) {
      return []
    }
    const page = store.page.get(block.pageId)
    return [
      {
        ...block,
        members,
        overflow: page
          ? getFollowBlockGeometry(page, block, elements).overflow
          : false,
        targetDisplay,
      },
    ]
  })
})
function memberNames(block: FollowBlock): string {
  return store.element
    .getMany(block.elementIds)
    .map((node) => node.name)
    .join('、')
}

function resolveTarget(block: FollowBlock) {
  const target = block.target
  const resolvedTarget = resolveLayoutTarget(
    store.document.data,
    block.pageId,
    target,
  )
  const resolvers = {
    element: () => {
      return {
        icon: 'select',
        kind: trans('designer.followManager.elementTarget'),
        name: resolvedTarget?.name,
      }
    },
    followBlock: () => {
      return {
        icon: 'link',
        kind: trans('designer.followBlock.defaultName'),
        name: resolvedTarget?.name,
      }
    },
    repeatGroup: () => {
      return {
        icon: 'loop',
        kind: trans('designer.followBlock.repeatTarget'),
        name: resolvedTarget?.name,
      }
    },
  }
  const resolved = resolvers[target.kind]()
  return {
    ...resolved,
    name: resolved.name ?? trans('designer.followManager.missingTarget'),
  }
}

function locateTarget(block: FollowBlock): void {
  const target = resolveLayoutTarget(
    store.document.data,
    block.pageId,
    block.target,
  )
  const ids = target?.elementIds ?? []
  execute('data.locateFollowElements', block.pageId, ids)
}

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}
</script>

<template>
  <base-dialog
    :visible="isActive"
    :title="trans('designer.followManager.dialogTitle')"
    :width="900"
    :height="540"
    :body-padding="false"
    @close="cancel()"
  >
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 flex-wrap gap-3 border-b border-edge p-3">
        <div class="min-w-55 flex-1">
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
      <p class="shrink-0 px-3 py-2 text-xs text-ink-dim">
        {{ trans('designer.followManager.createHint') }}
      </p>
      <div class="min-h-0 flex-1 overflow-auto">
        <table
          data-component="block-manager"
          class="w-full table-fixed text-left text-xs"
          :class="bem('block-manager')"
        >
          <thead class="sticky top-0 z-10 bg-panel-2 text-ink-dim">
            <tr>
              <th class="px-3 py-2 font-normal">
                {{ trans('designer.followManager.nameLabel') }}
              </th>
              <th class="w-68 px-3 py-2 font-normal">
                <div class="flex items-center gap-2">
                  <span>{{ trans('designer.followManager.targetLabel') }}</span>
                  <icon
                    name="arrow-right"
                    class="h-4 w-4 shrink-0 text-accent"
                  />
                  <span>{{ trans('designer.followManager.blockLabel') }}</span>
                </div>
              </th>
              <th class="w-28 px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.pageLabel') }}
              </th>
              <th class="w-19 px-3 py-2 font-normal">
                {{ trans('designer.followManager.gapLabel') }}
              </th>
              <th class="w-32 px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.actionsLabel') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="block in blocks"
              :key="block.id"
              class="border-b border-edge hover:bg-panel-2"
            >
              <td class="px-3 py-2">
                <div class="flex min-w-0 items-center gap-1">
                  <span class="truncate" :title="block.name">
                    {{ block.name }}
                  </span>
                  <span
                    v-if="block.overflow"
                    class="shrink-0 rounded-sm bg-warning-surface px-1 text-caption text-warning"
                  >
                    {{ trans('designer.followBlock.overflowLabel') }}
                  </span>
                </div>
                <div class="truncate text-ink-dim" :title="block.members">
                  {{ block.members }}
                </div>
              </td>
              <td class="px-3 py-2">
                <div class="flex flex-col">
                  <div
                    class="flex min-w-0 items-center gap-2 rounded border border-edge bg-panel px-2 py-1.5"
                  >
                    <icon
                      :name="block.targetDisplay.icon"
                      class="h-4 w-4 shrink-0 text-ink-dim"
                    />
                    <div class="min-w-0 flex-1">
                      <div
                        class="flex items-center gap-1 text-caption text-ink-dim"
                      >
                        <span>
                          {{ trans('designer.followManager.targetRoleLabel') }}
                        </span>
                        <span class="rounded bg-panel-2 px-1">
                          {{ block.targetDisplay.kind }}
                        </span>
                      </div>
                      <button
                        type="button"
                        class="block truncate text-left text-accent hover:underline"
                        :title="block.targetDisplay.name"
                        @click="locateTarget(block)"
                      >
                        {{ block.targetDisplay.name }}
                      </button>
                    </div>
                  </div>
                  <icon
                    name="layer-down"
                    class="my-0.5 ml-2 h-4 w-4 shrink-0 text-accent"
                  />
                  <div
                    class="flex min-w-0 items-center gap-2 rounded border border-accent/30 bg-accent/5 px-2 py-1.5"
                  >
                    <icon name="link" class="h-4 w-4 shrink-0 text-accent" />
                    <div class="min-w-0 flex-1">
                      <div class="text-caption text-ink-dim">
                        {{ trans('designer.followManager.followerRoleLabel') }}
                      </div>
                      <div
                        class="break-words font-medium text-ink"
                        :title="block.members"
                      >
                        <template
                          v-for="(node, index) in store.element.getMany(
                            block.elementIds,
                          )"
                          :key="node.id"
                        >
                          <span v-if="index">、</span>
                          <button
                            type="button"
                            class="text-accent hover:underline"
                            @click="
                              execute(
                                'data.locateFollowElements',
                                block.pageId,
                                [node.id],
                              )
                            "
                          >
                            {{ node.name }}
                          </button>
                        </template>
                      </div>
                      <div
                        class="mt-0.5 truncate text-caption text-ink-dim"
                        :title="block.name"
                      >
                        {{
                          trans('designer.followManager.blockNameLabel', {
                            name: block.name,
                          })
                        }}
                      </div>
                    </div>
                  </div>
                </div>
              </td>
              <td
                class="truncate px-3 py-2"
                :title="store.page.get(block.pageId)?.name"
              >
                {{ store.page.get(block.pageId)?.name }}
              </td>
              <td class="px-3 py-2">{{ block.gap }} mm</td>
              <td class="px-3 py-2">
                <div class="flex gap-1">
                  <t-button
                    shape="square"
                    variant="text"
                    :title="trans('designer.repeatManager.locateLabel')"
                    :aria-label="trans('designer.repeatManager.locateLabel')"
                    @click="execute('data.locateFollow', block.id)"
                  >
                    <template #icon>
                      <icon name="locate" class="h-4 w-4" />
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
                      <icon name="sliders" class="h-4 w-4" />
                    </template>
                  </t-button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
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

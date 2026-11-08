<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { FollowBlock } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const search = ref('')
const pageId = ref('')
const pendingRemovalId = ref<null | string>(null)
const pageOptions = computed(() => {
  return [
    { label: trans('designer.repeatManager.allPagesLabel'), value: '' },
    ...store.page.list.map((page) => {
      return { label: page.name, value: page.id }
    }),
  ]
})
const blocks = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return store.followBlock.list
    .map((block) => {
      return { ...block, targetDisplay: resolveTarget(block) }
    })
    .filter((block) => {
      return (
        (!pageId.value || block.pageId === pageId.value) &&
        `${block.name} ${memberNames(block)} ${block.targetDisplay.kind} ${block.targetDisplay.name}`
          .toLocaleLowerCase()
          .includes(query)
      )
    })
})
const pendingRemoval = computed(() => {
  return store.followBlock.find(pendingRemovalId.value ?? '')
})

function memberNames(block: FollowBlock): string {
  return store.element
    .getMany(block.elementIds)
    .map((node) => node.name)
    .join('、')
}

function resolveTarget(block: FollowBlock) {
  const target = block.target
  const resolvers = {
    element: () => {
      return {
        icon: 'select',
        kind: trans('designer.followManager.elementTarget'),
        name: store.element.get(target.id)?.name,
      }
    },
    followBlock: () => {
      return {
        icon: 'link',
        kind: trans('designer.followBlock.defaultName'),
        name: store.followBlock.find(target.id)?.name,
      }
    },
    repeatGroup: () => {
      return {
        icon: 'loop',
        kind: trans('designer.followBlock.repeatTarget'),
        name: store.repeatGroup.find(target.id)?.name,
      }
    },
  }
  const resolved = resolvers[target.kind]()
  return {
    ...resolved,
    name: resolved.name ?? trans('designer.followManager.missingTarget'),
  }
}

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

async function removeBlock(): Promise<void> {
  if (pendingRemoval.value) {
    await ctx.commands.execute('data.removeFollow', pendingRemoval.value.id)
  }
  pendingRemovalId.value = null
}

watch(
  () => store.ui.activeDialog.name,
  (name, previousName) => {
    pendingRemovalId.value = null
    if (name === 'follow-manager' && previousName !== 'follow') {
      search.value = ''
      pageId.value = ''
    }
  },
)
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'follow-manager'"
    :title="trans('designer.followManager.dialogTitle')"
    :width="900"
    :height="540"
    :body-padding="false"
    @close="store.ui.closeDialog()"
  >
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 flex-wrap gap-3 border-b border-edge p-3">
        <div class="min-w-[220px] flex-1">
          <div class="mb-1 text-[12px] text-ink-dim">
            {{ trans('designer.followManager.searchLabel') }}
          </div>
          <t-input
            v-model="search"
            clearable
            :aria-label="trans('designer.followManager.searchPlaceholder')"
            :placeholder="trans('designer.followManager.searchPlaceholder')"
          />
        </div>
        <div class="w-[180px] max-w-full shrink-0">
          <div class="mb-1 text-[12px] text-ink-dim">
            {{ trans('designer.repeatManager.pageLabel') }}
          </div>
          <t-select
            v-model="pageId"
            :aria-label="trans('designer.repeatManager.pageLabel')"
            :options="pageOptions"
          />
        </div>
      </div>
      <p class="shrink-0 px-3 py-2 text-[12px] text-ink-dim">
        {{ trans('designer.followManager.createHint') }}
      </p>
      <div class="min-h-0 flex-1 overflow-auto">
        <table class="block-manager w-full table-fixed text-left text-[12px]">
          <thead class="sticky top-0 z-10 bg-panel-2 text-ink-dim">
            <tr>
              <th class="px-3 py-2 font-normal">
                {{ trans('designer.followManager.nameLabel') }}
              </th>
              <th class="w-[270px] px-3 py-2 font-normal">
                <div class="flex items-center gap-2">
                  <span>{{ trans('designer.followManager.targetLabel') }}</span>
                  <icon
                    name="arrow-right"
                    class="h-4 w-4 shrink-0 text-accent"
                  />
                  <span>{{ trans('designer.followManager.blockLabel') }}</span>
                </div>
              </th>
              <th class="w-[110px] px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.pageLabel') }}
              </th>
              <th class="w-[75px] px-3 py-2 font-normal">
                {{ trans('designer.followManager.gapLabel') }}
              </th>
              <th class="w-[130px] px-3 py-2 font-normal">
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
                <div class="truncate" :title="block.name">{{ block.name }}</div>
                <div class="truncate text-ink-dim" :title="memberNames(block)">
                  {{ memberNames(block) }}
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
                        class="flex items-center gap-1 text-[10px] text-ink-dim"
                      >
                        <span>
                          {{ trans('designer.followManager.targetRoleLabel') }}
                        </span>
                        <span class="rounded bg-panel-2 px-1">
                          {{ block.targetDisplay.kind }}
                        </span>
                      </div>
                      <div
                        class="truncate text-ink"
                        :title="block.targetDisplay.name"
                      >
                        {{ block.targetDisplay.name }}
                      </div>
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
                      <div class="text-[10px] text-ink-dim">
                        {{ trans('designer.followManager.followerRoleLabel') }}
                      </div>
                      <div
                        class="break-words font-medium text-ink"
                        :title="memberNames(block)"
                      >
                        {{ memberNames(block) }}
                      </div>
                      <div
                        class="mt-0.5 truncate text-[10px] text-ink-dim"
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
                    @click="
                      execute('data.editFollow', block.id, 'follow-manager')
                    "
                  >
                    <template #icon>
                      <icon name="sliders" class="h-4 w-4" />
                    </template>
                  </t-button>
                  <t-button
                    shape="square"
                    theme="danger"
                    variant="text"
                    :title="trans('designer.followBlock.removeTitle')"
                    :aria-label="trans('designer.followBlock.removeTitle')"
                    @click="pendingRemovalId = block.id"
                  >
                    <template #icon>
                      <icon name="unlink" class="h-4 w-4" />
                    </template>
                  </t-button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <div
          v-if="blocks.length === 0"
          class="p-8 text-center text-[12px] text-ink-dim"
          role="status"
        >
          {{
            trans(
              store.followBlock.list.length
                ? 'designer.followManager.noResultsMessage'
                : 'designer.followManager.emptyMessage',
            )
          }}
        </div>
      </div>
    </div>
    <template #footer>
      <span class="mr-auto text-[12px] text-ink-dim">
        {{
          trans('designer.followManager.countLabel', { count: blocks.length })
        }}
      </span>
      <t-button
        :disabled="!ctx.commands.get('data.createFollow')?.enabled?.(ctx)"
        @click="execute('data.createFollow', 'follow-manager')"
      >
        {{ trans('designer.followBlock.createTitle') }}
      </t-button>
      <t-button variant="outline" @click="store.ui.closeDialog()">
        {{ trans('designer.repeatManager.closeButton') }}
      </t-button>
    </template>
  </base-dialog>
  <base-dialog
    v-if="pendingRemoval"
    :visible="true"
    :title="trans('designer.followBlock.removeTitle')"
    :width="420"
    :confirm-btn="{
      content: trans('designer.followBlock.removeTitle'),
      theme: 'danger',
    }"
    @confirm="removeBlock"
    @cancel="pendingRemovalId = null"
    @close="pendingRemovalId = null"
  >
    {{
      trans('designer.followManager.removeMessage', {
        name: pendingRemoval.name,
      })
    }}
  </base-dialog>
</template>

<style scoped src="./block-manager.css"></style>

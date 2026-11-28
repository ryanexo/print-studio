<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { WorkspaceCommandId } from '../../services/commands'
import type { WorkspaceSearchTarget } from '../../services/search'

import ClientIcon from '../../components/client-icon.vue'
import { useKeyboardShortcuts } from '../../composables/use-keyboard-shortcuts'
import { trans } from '../../locales/runtime'
import { searchWorkspaceCommands } from '../../services/commands'
import { searchWorkspaceData } from '../../services/search'

const props = defineProps<{
  developer: boolean
  recent: readonly WorkspaceCommandId[]
  shortcut: string
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'info' | 'jobs' | 'logs' | 'printers'
  >
}>()
const emit = defineEmits<{
  close: []
  execute: [id: WorkspaceCommandId]
  select: [target: WorkspaceSearchTarget]
}>()
const query = ref('')
const selected = ref(0)
const input = ref<HTMLInputElement>()
const root = ref<HTMLElement>()
const results = computed(() => {
  const commands = searchWorkspaceCommands(query.value, props.developer, {
    recent: props.recent,
  }).map((command) => {
    return {
      command: command.id,
      detail:
        !query.value.trim() && props.recent.includes(command.id)
          ? trans('client.workspace.recentCommand')
          : '',
      group: trans(`client.workspace.commandGroups.${command.group}`),
      icon: command.icon,
      key: `command:${command.id}`,
      label: trans(command.label),
      target: undefined,
    }
  })
  const matches = searchWorkspaceData(query.value, {
    info: props.workspace.info.value,
    jobs: props.workspace.jobs.value,
    logs: props.workspace.logs.value,
    printers: props.workspace.printers.value,
  }).map((result) => {
    return { ...result, command: undefined, group: trans(result.group) }
  })
  return query.value.trim() ? [...commands, ...matches] : commands
})

function moveSelection(direction: number): void {
  if (results.value.length) {
    selected.value =
      (selected.value + direction + results.value.length) % results.value.length
  }
}
function executeSelection(): void {
  const result = results.value[selected.value]
  if (result?.command) {
    emit('execute', result.command)
  } else if (result?.target) {
    emit('select', result.target)
  }
}
function restoreInputFocus(): void {
  input.value?.focus()
}
function selectResult(index: number): void {
  selected.value = index
  executeSelection()
}

useKeyboardShortcuts(
  [
    { run: () => emit('close'), shortcut: 'Escape' },
    { run: () => moveSelection(1), shortcut: 'ArrowDown' },
    { run: () => moveSelection(-1), shortcut: 'ArrowUp' },
    { run: executeSelection, shortcut: 'Enter' },
    { run: restoreInputFocus, shortcut: 'Tab' },
    { run: restoreInputFocus, shortcut: 'Shift+Tab' },
  ],
  { isolate: true, target: () => root.value },
)

watch([query, results], ([nextQuery, next], [previousQuery, previous]) => {
  if (nextQuery !== previousQuery) {
    selected.value = 0
    return
  }
  const key = previous[selected.value]?.key
  const index = next.findIndex((result) => result.key === key)
  selected.value = Math.max(0, index)
})
watch(selected, () => {
  void nextTick(() => {
    document
      .getElementById(`client-command-${selected.value}`)
      ?.scrollIntoView({ block: 'nearest' })
  })
})
onMounted(() => input.value?.focus())
</script>

<template>
  <div
    class="fixed inset-0 z-[10000] flex items-start justify-center bg-mask px-5 pt-[14vh] pb-5"
    @pointerdown.self="emit('close')"
  >
    <section
      ref="root"
      :aria-label="trans('client.workspace.commandPalette')"
      aria-modal="true"
      class="flex max-h-[min(520px,75vh)] w-full max-w-[560px] flex-col overflow-hidden rounded-client-panel border border-edge bg-client-floating shadow-client-panel"
      role="dialog"
    >
      <div class="flex min-h-14 items-center gap-3 border-b border-edge px-4">
        <client-icon
          class="size-4 flex-none text-client-ink-brand"
          name="search"
        />
        <input
          ref="input"
          v-model="query"
          :aria-activedescendant="
            results.length ? `client-command-${selected}` : undefined
          "
          :aria-label="trans('client.workspace.searchCommands')"
          :placeholder="trans('client.workspace.searchPlaceholder')"
          aria-autocomplete="list"
          aria-controls="client-command-results"
          aria-expanded="true"
          class="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-ink outline-0"
          role="combobox"
          type="text"
        />
        <kbd
          class="rounded-sm bg-app px-1.25 py-0.5 font-[inherit] text-xs text-ink-dim"
        >
          ESC
        </kbd>
      </div>
      <div
        id="client-command-results"
        class="overflow-auto p-1.5"
        role="listbox"
      >
        <p
          v-if="!results.length"
          class="m-0 px-3 py-8 text-center text-ink-dim"
        >
          {{ trans('client.workspace.noCommands') }}
        </p>
        <button
          v-for="(result, index) in results"
          :id="`client-command-${index}`"
          :key="result.key"
          :aria-selected="selected === index"
          class="flex min-h-9.5 w-full items-center gap-3 rounded-desktop border-0 bg-transparent px-2.5 text-left text-ink aria-selected:bg-accent-soft aria-selected:text-client-ink-brand"
          role="option"
          tabindex="-1"
          type="button"
          @click="selectResult(index)"
          @mouseenter="selected = index"
        >
          <client-icon
            class="size-4 flex-none text-ink-dim"
            :name="result.icon"
          />
          <span class="grid min-w-0 gap-0.5">
            <span class="truncate">{{ result.label }}</span>
            <small v-if="result.detail" class="truncate text-ink-dim">
              {{ result.detail }}
            </small>
          </span>
          <small class="ml-auto text-ink-dim">{{ result.group }}</small>
        </button>
      </div>
      <footer
        class="flex justify-between border-t border-edge px-4 py-2 text-xs text-ink-dim"
      >
        <span>{{ trans('client.workspace.commandHint') }}</span>
        <span>{{ shortcut }}</span>
      </footer>
    </section>
  </div>
</template>

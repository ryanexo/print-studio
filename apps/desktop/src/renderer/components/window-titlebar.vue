<script setup lang="ts">
import { trans } from '../locales/runtime'
import ClientIcon from './client-icon.vue'

const props = withDefaults(
  defineProps<{
    compact?: boolean
    draggable?: boolean
    mac?: boolean
    maximizable?: boolean
    maximized?: boolean
    title?: string
  }>(),
  {
    compact: false,
    draggable: true,
    mac: false,
    maximizable: true,
    maximized: false,
    title: '',
  },
)
const emit = defineEmits<{ close: []; maximize: []; minimize: [] }>()

function maximize(): void {
  if (!props.compact && props.maximizable) {
    emit('maximize')
  }
}
</script>

<template>
  <header
    class="window-titlebar flex flex-none items-center justify-between text-ink select-none"
    :class="[
      compact
        ? 'h-10.5 w-full border-0 bg-transparent'
        : 'h-12 border-b border-edge bg-panel',
      draggable ? '[-webkit-app-region:drag]' : '[-webkit-app-region:no-drag]',
      { 'flex-row-reverse': mac },
    ]"
    @dblclick="maximize"
  >
    <div
      class="window-titlebar__title grid h-full min-w-0 flex-1 grid-cols-1 items-center"
    >
      <slot>
        <span class="truncate px-6">{{ title }}</span>
      </slot>
    </div>
    <div
      class="window-titlebar__actions flex shrink-0 items-center self-stretch [-webkit-app-region:no-drag]"
      :class="{ 'flex-row-reverse pl-2': mac }"
      @dblclick.stop
    >
      <slot name="actions" />
      <template v-if="!compact">
        <button
          :aria-label="trans('client.workspace.minimize')"
          class="window-titlebar__control grid h-full flex-none place-items-center border-0 bg-transparent p-0 text-ink-dim hover:bg-panel-2 hover:text-ink active:bg-panel-3 focus-visible:outline-offset-[-2px]"
          :class="mac ? 'w-8' : 'w-11.5'"
          type="button"
          @click="emit('minimize')"
        >
          <client-icon class="size-4" name="minimize" />
        </button>
        <button
          v-if="maximizable"
          :aria-label="
            maximized
              ? trans('client.workspace.restore')
              : trans('client.workspace.maximize')
          "
          class="window-titlebar__control grid h-full flex-none place-items-center border-0 bg-transparent p-0 text-ink-dim hover:bg-panel-2 hover:text-ink active:bg-panel-3 focus-visible:outline-offset-[-2px]"
          :class="mac ? 'w-8' : 'w-11.5'"
          type="button"
          @click="emit('maximize')"
        >
          <client-icon
            class="size-4"
            :name="maximized ? 'restore' : 'maximize'"
          />
        </button>
      </template>
      <button
        :aria-label="trans('client.workspace.closeWindow')"
        class="window-titlebar__control window-titlebar__control--close grid h-full flex-none place-items-center border-0 bg-transparent p-0 text-ink-dim hover:bg-danger-surface hover:text-danger active:bg-danger-surface-hover focus-visible:outline-offset-[-2px]"
        :class="mac ? 'w-8' : 'w-11.5'"
        type="button"
        @click="emit('close')"
      >
        <client-icon class="size-4" name="close" />
      </button>
    </div>
  </header>
</template>

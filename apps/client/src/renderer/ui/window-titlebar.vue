<script setup lang="ts">
import { trans } from '../locales/runtime'
import ClientIcon from './client-icon.vue'

const props = withDefaults(
  defineProps<{
    compact?: boolean
    maximizable?: boolean
    maximized?: boolean
    title?: string
  }>(),
  { compact: false, maximizable: true, maximized: false, title: '' },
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
    :class="['window-titlebar', { 'window-titlebar--compact': compact }]"
    @dblclick="maximize"
  >
    <div class="window-titlebar__title">
      <slot>{{ title }}</slot>
    </div>
    <div class="window-titlebar__actions" @dblclick.stop>
      <slot name="actions" />
      <template v-if="!compact">
        <button
          :aria-label="trans('client.workspace.minimize')"
          class="window-titlebar__control"
          type="button"
          @click="emit('minimize')"
        >
          <ClientIcon name="minimize" />
        </button>
        <button
          v-if="maximizable"
          :aria-label="
            trans(
              maximized
                ? 'client.workspace.restore'
                : 'client.workspace.maximize',
            )
          "
          class="window-titlebar__control"
          type="button"
          @click="emit('maximize')"
        >
          <ClientIcon :name="maximized ? 'restore' : 'maximize'" />
        </button>
      </template>
      <button
        :aria-label="trans('client.workspace.closeWindow')"
        class="window-titlebar__control window-titlebar__control--close"
        type="button"
        @click="emit('close')"
      >
        <ClientIcon name="close" />
      </button>
    </div>
  </header>
</template>

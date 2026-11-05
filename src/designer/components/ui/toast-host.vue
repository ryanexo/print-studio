<script setup lang="ts">
import { useZIndex } from '@/composables/use-z-index'
import { useEditorContext } from '@/designer/context/editor-context'

const store = useEditorContext().store()
const { zIndex } = useZIndex(() => store.ui.toasts.length > 0, {
  interactive: false,
})
</script>

<template>
  <teleport to="body">
    <div
      class="pointer-events-none fixed bottom-10 right-4 flex flex-col items-end gap-2"
      :style="{ zIndex }"
    >
      <transition-group
        enter-active-class="transition duration-200"
        enter-from-class="translate-y-2 opacity-0"
        leave-active-class="transition duration-200"
        leave-to-class="opacity-0"
      >
        <div
          v-for="item in store.ui.toasts"
          :key="item.id"
          class="rounded-[3px] border px-3 py-2 text-[12px] shadow-lg backdrop-blur"
          :class="
            item.kind === 'error'
              ? 'border-danger/60 bg-danger/15 text-danger'
              : item.kind === 'success'
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-edge bg-panel-2/95 text-ink'
          "
        >
          {{ item.text }}
        </div>
      </transition-group>
    </div>
  </teleport>
</template>

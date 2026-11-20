<script setup lang="ts">
import { computed } from 'vue'

import type { PluginView } from '@/designer/plugins/plugin-context'

import { ErrorBoundary } from '@/components/error-fallback'
import { useEditorContext } from '@/designer/context/editor-context'

const props = defineProps<{ name: string }>()
const context = useEditorContext()
const entries = computed(() => context.extensions.list<PluginView>(props.name))
</script>

<template>
  <error-boundary
    v-for="entry in entries"
    :key="`${entry.pluginId}:${entry.id}`"
    :runtime="context.errors"
  >
    <component :is="entry.value.component" v-bind="entry.value.props" />
  </error-boundary>
</template>

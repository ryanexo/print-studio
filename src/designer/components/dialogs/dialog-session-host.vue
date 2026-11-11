<script setup lang="ts">
import type { DialogState } from '@/designer/stores/types'

import { useEditorContext } from '@/designer/context/editor-context'

const props = defineProps<{ name: DialogState['name'] }>()
const store = useEditorContext().store()
</script>

<template>
  <template
    v-for="session in store.ui.dialogSessions(props.name)"
    :key="session.id"
  >
    <slot :session="session" />
  </template>
</template>

<script setup lang="ts">
const paths = {
  chevron: 'm7 10 5 5 5-5',
  close: 'M6 6l12 12M18 6 6 18',
  connection:
    'M9 15 15 9M8 10l-2 2a4 4 0 0 0 6 6l2-2M16 14l2-2a4 4 0 0 0-6-6l-2 2',
  home: 'M3 10 12 3l9 7M5 9v11h14V9M9 20v-6h6v6',
  maximize: 'M5 5h14v14H5z',
  minimize: 'M5 12h14',
  print:
    'M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v4a2 2 0 0 1-2 2h-2M7 14h10v7H7zM17 11h.01',
  restore: 'M8 5h11v11M5 8h11v11H5z',
  task: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  tools: 'M14 6a4 4 0 0 0-5 5L4 16a2 2 0 0 0 3 3l5-5a4 4 0 0 0 5-5l-3 2-2-2z',
} as const

defineProps<{ name: keyof typeof paths }>()
</script>

<template>
  <svg
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    stroke-width="1.6"
    viewBox="0 0 24 24"
  >
    <path :d="paths[name]" />
  </svg>
</template>

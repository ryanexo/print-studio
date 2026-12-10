<script setup lang="ts">
const paths = {
  about: 'M12 17v-5M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  alert:
    'M10.29 3.86a2 2 0 0 1 3.42 0l7 12A2 2 0 0 1 19 19H5a2 2 0 0 1-1.71-3.14l7-12ZM12 9v4M12 17h.01',
  check: 'm20 6-11 11-5-5',
  chevron: 'm9 18 6-6-6-6',
  'chevron-down': 'm6 9 6 6 6-6',
  'chevron-up': 'm18 15-6-6-6 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  close: 'M6 6l12 12M18 6 6 18',
  connection:
    'M9 15 15 9M8 10l-2 2a4 4 0 0 0 6 6l2-2M16 14l2-2a4 4 0 0 0-6-6l-2 2',
  copy: 'M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  dashboard: 'M4 4h7v7H4zM13 4h7v5h-7zM4 13h7v7H4zM13 11h7v9h-7z',
  delete: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  document:
    'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.3 9a2.8 2.8 0 1 1 4.15 2.45C12.45 12 12 12.45 12 13.5M12 17h.01',
  home: 'M3 10 12 3l9 7M5 9v11h14V9M9 20v-6h6v6',
  logs: 'M4 5h16M4 10h16M4 15h10M4 20h10',
  maximize: 'M5 5h14v14H5z',
  minimize: 'M5 12h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  panel: 'M4 4h16v16H4zM9 4v16',
  print:
    'M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v4a2 2 0 0 1-2 2h-2M7 14h10v7H7zM17 11h.01',
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  restore: 'M8 5h11v11M5 8h11v11H5z',
  search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16ZM21 21l-4.35-4.35',
  settings:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM19 13.5v-3l-2-.6a7 7 0 0 0-.6-1.5l1-1.8-2.1-2.1-1.8 1A7 7 0 0 0 12 5l-.6-2h-3l-.6 2a7 7 0 0 0-1.5.6l-1.8-1-2.1 2.1 1 1.8a7 7 0 0 0-.6 1.5l-2 .6v3l2 .6a7 7 0 0 0 .6 1.5l-1 1.8 2.1 2.1 1.8-1a7 7 0 0 0 1.5.6l.6 2h3l.6-2a7 7 0 0 0 1.5-.6l1.8 1 2.1-2.1-1-1.8a7 7 0 0 0 .6-1.5z',
  task: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  tools: 'M14 6a4 4 0 0 0-5 5L4 16a2 2 0 0 0 3 3l5-5a4 4 0 0 0 5-5l-3 2-2-2z',
  update: 'M12 16V8m-4 4 4-4 4 4M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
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
    :stroke-width="name === 'help' ? 2.15 : 1.6"
    viewBox="0 0 24 24"
  >
    <path :d="paths[name]" />
  </svg>
</template>

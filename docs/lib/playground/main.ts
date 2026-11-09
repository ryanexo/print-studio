import { createApp, h } from 'vue'

import './styles.css'
import AppShell from './app-shell.vue'
import { resolvePlaygroundExample } from './example-registry'

const params = new URLSearchParams(window.location.search)
const entry = resolvePlaygroundExample(params.get('example'))
const embedded = params.has('embed')

createApp({
  render: () =>
    h(
      AppShell,
      { example: entry.id, embedded },
      { default: () => h(entry.component) },
    ),
}).mount('#app')

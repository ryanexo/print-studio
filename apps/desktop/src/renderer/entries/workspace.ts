import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from '../layouts/workspace-app.vue'
import { desktopI18n } from '../locales/runtime'
import { createWorkspaceRouter } from '../router'
import { installDesktopDragPolicy } from '../services/desktop-drag'
import '../styles/style.css'

installDesktopDragPolicy(document)

const router = createWorkspaceRouter()
await router.replace({ name: 'overview' })
await router.isReady()
createApp(App).use(createPinia()).use(desktopI18n).use(router).mount('#app')

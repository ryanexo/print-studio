import { createApp } from 'vue'

import App from '../layouts/workspace-app.vue'
import { desktopI18n } from '../locales/runtime'
import { createWorkspaceRouter } from '../router'
import '../styles/style.css'

const router = createWorkspaceRouter()
await router.replace({ name: 'overview' })
await router.isReady()
createApp(App).use(desktopI18n).use(router).mount('#app')

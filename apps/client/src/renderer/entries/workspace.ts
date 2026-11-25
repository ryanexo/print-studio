import { createApp } from 'vue'

import { desktopI18n } from '../locales/runtime'
import App from '../workspace/components/workspace-app.vue'
import { createWorkspaceRouter } from '../workspace/routes'
import '../styles/style.css'

const router = createWorkspaceRouter()
await router.replace({ name: 'overview' })
await router.isReady()
createApp(App).use(desktopI18n).use(router).mount('#app')

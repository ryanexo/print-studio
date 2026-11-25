import { createApp } from 'vue'

import { desktopI18n } from '../locales/runtime'
import App from './workspace-app.vue'
import '../style.css'

createApp(App).use(desktopI18n).mount('#app')

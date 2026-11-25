import { createApp } from 'vue'

import App from '../dialogs/dialog-app.vue'
import { desktopI18n } from '../locales/runtime'
import '../styles/style.css'

createApp(App).use(desktopI18n).mount('#app')

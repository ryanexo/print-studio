import { createApp } from 'vue'

import PrintPreview from '../dialogs/print-preview.vue'
import { desktopI18n, trans } from '../locales/runtime'
import '../styles/style.css'

document.title = trans('client.printPreview.title')
createApp(PrintPreview).use(desktopI18n).mount('#app')

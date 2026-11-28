import { createApp } from 'vue'

import { desktopI18n, trans } from '../locales/runtime'
import PrintPreview from '../pages/print-preview.vue'
import '../styles/style.css'

document.title = trans('client.printPreview.title')
createApp(PrintPreview).use(desktopI18n).mount('#app')

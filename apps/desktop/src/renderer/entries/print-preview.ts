import { createApp } from 'vue'

import { desktopI18n, trans } from '../locales/runtime'
import PrintPreview from '../pages/print-preview.vue'
import { installDesktopDragPolicy } from '../services/desktop-drag'
import '../styles/style.css'

installDesktopDragPolicy(document)

document.title = trans('client.printPreview.title')
createApp(PrintPreview).use(desktopI18n).mount('#app')

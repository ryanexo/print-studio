import { trans } from '@printstack/print-studio'
import { createApp } from 'vue'

import App from './App.vue'
import './assets/style.css'

document.title = trans('example.app.htmlTitle')
createApp(App).mount('#app')

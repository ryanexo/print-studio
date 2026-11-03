import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from './app.vue'
import { installDesigner } from '@/designer/context/editor-context'

import './styles/main.css'

const app = createApp(App)

app.use(createPinia())
installDesigner(app)
app.mount('#app')

import { createApp } from 'vue'

import App from './App.vue'
import { installAppErrorCapturer } from './core/error-capturer'
import { errorRuntime } from './core/errors/runtime'
import './assets/style.css'

const app = createApp(App)
installAppErrorCapturer({ app, errors: errorRuntime })
app.mount('#app')

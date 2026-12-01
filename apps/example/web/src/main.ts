import { createApp } from 'vue'

import App from './App.vue'
import { installRouter } from './platform/router'
import { installState } from './platform/state'
import './style.css'

function start() {
  const app = createApp(App)
  installState(app)
  installRouter(app)
  app.mount('#app')
}

start()

import { createApp } from './bootstrap'

import 'tdesign-vue-next/es/style/index.css'

import '../styles/tdesign-theme.css'
import '../styles/main.css'

void createApp().then((app) => {
  import.meta.hot?.dispose(app.dispose)
})

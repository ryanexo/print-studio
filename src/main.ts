import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { installDesigner } from '@/designer/context/editor-context'

import App from './app.vue'

// 样式顺序有约束：TDesign 基线（token + reset）→ 设计器 token 覆盖层 → 设计器基础样式
import 'tdesign-vue-next/es/style/index.css'

import './styles/tdesign-theme.css'
import './styles/main.css'

// TDesign 深色基线：未逐项钉死的 token（warning / success / 灰阶等）走官方深色板，
// 设计器专属色彩由 tdesign-theme.css 覆盖层对齐现有风格
document.documentElement.setAttribute('theme-mode', 'dark')

const app = createApp(App)

app.use(createPinia())
installDesigner(app)
app.mount('#app')

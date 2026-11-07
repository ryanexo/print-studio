import { createPinia } from 'pinia'
import { createApp, watchEffect } from 'vue'

import { installDesigner } from '@/designer/context/editor-context'
import { configureAppI18n, i18n, restoreLocale, trans } from '@/locales'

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
const ctx = installDesigner(app, { rendering: { worker: true } })
configureAppI18n({
  onError: function (error) {
    void ctx.errors.capture(error)
  },
  storage: {
    get: function () {
      return localStorage.getItem('print-studio.locale')
    },
    set: function (locale) {
      localStorage.setItem('print-studio.locale', locale)
    },
  },
})
app.use(i18n)
watchEffect(() => {
  document.title = trans('app.app.browserTitle')
})
void restoreLocale().then(() => {
  app.mount('#app')
})

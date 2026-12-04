import { useTitle } from '@vueuse/core'
import { MessagePlugin } from 'tdesign-vue-next'
import { createApp } from 'vue'

import App from '@/app.vue'
import { startErrorCapture } from '@/core/errors'
import { DEFAULT_LOCALE, i18n, restoreLocale, trans } from '@/locales'
import { router } from '@/router'
import { pinia } from '@/stores'
import '@/assets/main.css'

async function bootstrap() {
  const app = createApp(App)
  startErrorCapture(app, (message) => {
    void MessagePlugin.error(message)
  })

  app.use(pinia)
  app.use(i18n)

  await restoreLocale(DEFAULT_LOCALE)

  app.use(router)
  await router.isReady()

  useTitle(() => {
    const appTitle = import.meta.env.VITE_APP_TITLE || trans('common.app.title')
    return [router.currentRoute.value.meta.title, appTitle]
      .filter(Boolean)
      .join(' - ')
  })
  app.mount('#app')
}

void bootstrap()

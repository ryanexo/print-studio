import type { App } from 'vue'

import { watchEffect } from 'vue'

import { configureAppI18n, i18n, restoreLocale, trans } from './index'

export async function setupAppI18n(
  app: App,
  onError: (error: unknown) => void,
): Promise<void> {
  configureAppI18n({
    onError,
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

  const stopTitleSync = watchEffect(() => {
    document.title = trans('app.app.browserTitle')
  })
  app.onUnmount(stopTitleSync)

  await restoreLocale()
}

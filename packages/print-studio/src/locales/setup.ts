import type { App } from 'vue'

import { watchEffect } from 'vue'

import type { PreferenceStorage } from '@/designer-types'

import { configureAppI18n, i18n, restoreLocale, trans } from './index'

export async function setupAppI18n(
  app: App,
  onError: (error: unknown) => void,
  preferenceStorage?: PreferenceStorage,
): Promise<() => void> {
  configureAppI18n({
    onError,
    storage: {
      get: function () {
        return preferenceStorage
          ? preferenceStorage.get('print-studio.locale')
          : localStorage.getItem('print-studio.locale')
      },
      set: function (locale) {
        if (preferenceStorage) {
          preferenceStorage.set('print-studio.locale', locale)
        } else {
          localStorage.setItem('print-studio.locale', locale)
        }
      },
    },
  })
  app.use(i18n)

  const stopTitleSync = watchEffect(() => {
    document.documentElement.lang = i18n.global.locale.value
    document.title = trans('app.app.browserTitle')
  })
  app.onUnmount(stopTitleSync)

  try {
    await restoreLocale()

    return stopTitleSync
  } catch (error) {
    stopTitleSync()
    throw error
  }
}

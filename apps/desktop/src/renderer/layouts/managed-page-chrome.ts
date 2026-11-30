import { createApp, h, ref } from 'vue'

import type { InteractionPageApi, PageWindowAction } from '../../shared/interaction'

import WindowTitlebar from '../components/window-titlebar.vue'
import { desktopI18n } from '../locales/runtime'
import '../styles/page-theme.css'

/** 挂载受管页面标题栏并订阅窗口状态，页面卸载时释放资源。 */
export function mountManagedPageChrome(bridge: InteractionPageApi): void {
  const container = document.createElement('div')
  container.className = 'managed-page-chrome'
  document.body.prepend(container)

  const maximized = ref(false)
  const unsubscribe = bridge.onState((value) => {
    maximized.value = value
  })

  /** 通过受限的页面桥接操作本窗口。 */
  function action(name: PageWindowAction): void {
    void bridge.action(name).catch((cause: unknown) => {
      console.error('Managed window action failed', cause)
    })
  }

  const app = createApp({
    render: () =>
      h(WindowTitlebar, {
        maximizable: bridge.chrome.maximizable,
        maximized: maximized.value,
        onClose: () => action('close'),
        onMaximize: () => action('maximize'),
        onMinimize: () => action('minimize'),
        title: bridge.chrome.title || document.title,
      }),
  }).use(desktopI18n)
  app.mount(container)
  window.addEventListener(
    'unload',
    () => {
      unsubscribe()
      app.unmount()
    },
    { once: true },
  )
}

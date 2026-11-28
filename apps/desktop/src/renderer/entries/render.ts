import { renderPrintDocument } from '../services/print-document'

Object.assign(window, { renderPrintDocument })

if (window.interactionPage) {
  const bridge = window.interactionPage
  const { mountManagedPageChrome } =
    await import('../layouts/managed-page-chrome')
  mountManagedPageChrome(bridge)
}

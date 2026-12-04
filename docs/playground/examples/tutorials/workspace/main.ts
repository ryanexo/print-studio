import { createDesigner } from '@printstack/print-studio'

import template from '../../shipping-label/template.json'

const key = 'docs:workspace-template'
const studio = createDesigner({
  storage: false,
  onSave: async (snapshot) =>
    localStorage.setItem(key, JSON.stringify(snapshot)),
})
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
studio.document.loadJson(localStorage.getItem(key) ?? JSON.stringify(template))
await studio.mount({ el: document.body })

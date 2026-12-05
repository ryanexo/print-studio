import { createDesigner } from '@printstack/print-studio'

import template from '../../shipping-label/template.json'
import { input } from '../../shipping-label/data'

const key = 'docs:workspace-template'
const studio = createDesigner({
  storage: false,
  onSave: async (snapshot) =>
    localStorage.setItem(key, JSON.stringify(snapshot)),
})
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
const saved = localStorage.getItem(key)
studio.document.loadJson(saved ?? JSON.stringify(template))
if (!saved) {
  for (const source of studio.dataSource.list) {
    studio.dataSource.upsert({
      ...source,
      sampleData: input[source.key as keyof typeof input],
    })
  }
}
await studio.mount({ el: document.body })

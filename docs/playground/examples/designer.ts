import { createDesigner } from '@printstack/print-studio'

export function openTemplate(template: unknown) {
  const studio = createDesigner({ storage: false })
  window.addEventListener('pagehide', () => studio.dispose(), { once: true })
  studio.document.loadJson(JSON.stringify(template))
  return studio
}

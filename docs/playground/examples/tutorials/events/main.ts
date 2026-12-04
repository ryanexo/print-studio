import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
const panel = document.createElement('pre')
const documentName = studio.document.data.name
const rename = document.createElement('button')
rename.textContent = '重命名文档'
document.body.append(rename, panel)
const unsubscribe = studio.events.on('document:changed', () => {
  panel.textContent += `document:changed：${studio.document.data.name}\n`
})
window.addEventListener('pagehide', unsubscribe, { once: true })
let version = 0
rename.onclick = () => studio.document.rename(`${documentName} ${++version}`)

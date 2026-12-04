import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
const panel = document.createElement('pre')
const rename = document.createElement('button')
rename.textContent = '重命名文档'
document.body.append(rename, panel)
const update = () => {
  panel.textContent = JSON.stringify(studio.state.getSnapshot(), null, 2)
}
const unsubscribe = studio.state.subscribe(update)
window.addEventListener('pagehide', unsubscribe, { once: true })
rename.onclick = () => studio.document.rename('状态已更新')
update()

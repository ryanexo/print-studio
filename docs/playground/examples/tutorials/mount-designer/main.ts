import template from '../../shipping-label/template.json'
import { openTemplate } from '../../designer'

const studio = openTemplate(template)
const toolbar = document.createElement('button')
toolbar.textContent = '卸载设计器'
const host = document.createElement('div')
host.style.cssText = 'height:calc(100% - 36px);min-height:0'
document.body.append(toolbar, host)
await studio.mount({ el: host })
let mounted = true
toolbar.onclick = async () => {
  toolbar.disabled = true
  try {
    if (mounted) studio.unmount()
    else await studio.mount({ el: host })
    mounted = !mounted
    toolbar.textContent = mounted ? '卸载设计器' : '重新挂载设计器'
  } finally {
    toolbar.disabled = false
  }
}

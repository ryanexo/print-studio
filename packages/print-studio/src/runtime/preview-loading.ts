import { trans } from '../locales/runtime'

/** 无需框架即可先显示并关闭正在启动的预览。 */
export function mountPreviewLoading(
  host: HTMLElement,
  close: () => void,
): () => void {
  const { ownerDocument: document } = host
  const panel = document.createElement('div')
  panel.dataset.previewLoading = ''
  panel.style.cssText =
    'position:absolute;inset:0;z-index:1;display:grid;place-content:center;justify-items:center;gap:12px;background:var(--color-floating-panel,Canvas);color:var(--color-ink,CanvasText);font:inherit'
  const message = document.createElement('span')
  message.setAttribute('role', 'status')
  message.textContent = trans('core.output.loadingPreview')
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = trans('core.output.closePreview')
  button.onclick = close
  panel.append(message, button)
  host.append(panel)
  return () => panel.remove()
}

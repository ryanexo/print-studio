/**
 * 文件与打印输出服务：下载、通过隐藏 iframe 调用浏览器打印。
 */

import { loadFrameHtml } from '../../core/render/frame'

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 4000)
}

export function downloadText(
  filename: string,
  text: string,
  mime = 'application/json',
): void {
  downloadBlob(filename, new Blob([text], { type: `${mime};charset=utf-8` }))
}

/** 用隐藏 iframe 加载 HTML 并唤起系统打印对话框 */
export async function printHtml(
  html: string,
  imageLoadTimeoutMs?: number,
): Promise<void> {
  const existing = document.getElementById('print-studio-print-frame')
  existing?.remove()
  const iframe = document.createElement('iframe')
  iframe.id = 'print-studio-print-frame'
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.visibility = 'hidden'
  document.body.appendChild(iframe)
  try {
    await loadFrameHtml(iframe, html, { imageLoadTimeoutMs })
    const window = iframe.contentWindow
    if (window) {
      window.focus()
      window.print()
    }
  } catch (error) {
    iframe.remove()
    throw error
  } finally {
    setTimeout(() => {
      iframe.remove()
    }, 60000)
  }
}

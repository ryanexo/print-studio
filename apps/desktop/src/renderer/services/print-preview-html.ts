const resourcePolicy =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"

/** 去掉打印版面中可能导航或加载页面的元素，仅保留预览内容。 */
export function readPrintPreviewHtml(html: string): Document {
  const preview = new DOMParser().parseFromString(html, 'text/html')
  preview
    .querySelectorAll(
      'base, meta[http-equiv], iframe, frame, object, embed, script',
    )
    .forEach((element) => element.remove())
  preview.querySelectorAll('a, area').forEach((element) => {
    element.removeAttribute('href')
    element.removeAttribute('xlink:href')
  })
  return preview
}

/** 将资源策略置于版面资源之前，再附加当前查看方式的样式。 */
export function serializePrintPreview(
  preview: Document,
  styles: string,
): string {
  const policy = preview.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = resourcePolicy
  preview.head.prepend(policy)
  const style = preview.createElement('style')
  style.textContent = styles
  preview.head.append(style)
  return `<!doctype html>${preview.documentElement.outerHTML}`
}

/** 阻止普通内容触发浏览器原生拖拽，保留明确启用的拖拽和可编辑内容。 */
export function preventUnintendedDrag(event: DragEvent): void {
  const target = event.target
  if (!(target instanceof Element)) {
    return
  }
  const draggable = target.closest('[draggable]')
  if (draggable?.getAttribute('draggable') === 'true') {
    return
  }
  const editable = target.closest(
    '[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i], [contenteditable="false" i]',
  )
  if (
    target.closest('input, textarea') ||
    (editable &&
      editable.getAttribute('contenteditable')?.toLowerCase() !== 'false')
  ) {
    return
  }
  event.preventDefault()
}

/** 为桌面窗口设置默认拖拽行为，不影响从外部拖入文件。 */
export function installDesktopDragPolicy(document: Document): void {
  document.addEventListener('dragstart', preventUnintendedDrag, true)
}

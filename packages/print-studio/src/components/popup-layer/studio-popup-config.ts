/** TDesign 会将首个配置用作全局回退；按触发器定位视图，不持有任何视图实例。 */
export const studioPopupConfig = { attach: { popup: attachPopup } }

/** 让嵌套弹层继承所属视图的样式；宿主触发器仍挂载到自己的文档。 */
function attachPopup(trigger?: HTMLElement): HTMLElement {
  return (
    trigger?.closest<HTMLElement>('[data-print-studio]') ??
    trigger?.ownerDocument.body ??
    document.body
  )
}

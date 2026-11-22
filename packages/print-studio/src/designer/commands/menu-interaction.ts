/** 标记「指针事件发生时保持菜单打开」的元素 class，教程弹层等悬浮 UI 使用。 */
export const MENU_KEEP_OPEN_CLASS = 'menu-interaction--keep-open'

/** 判断事件路径上是否命中保持菜单打开的标记元素（菜单据此跳过外部点击关闭）。 */
export function shouldKeepMenuOpen(event: Event): boolean {
  return event.composedPath().some((target) => {
    return (
      target instanceof Element &&
      target.classList.contains(MENU_KEEP_OPEN_CLASS)
    )
  })
}

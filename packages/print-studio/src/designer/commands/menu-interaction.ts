/** 判断事件路径上是否命中保持菜单打开的标记元素（菜单据此跳过外部点击关闭）。 */
export function shouldKeepMenuOpen(event: Event): boolean {
  return event.composedPath().some((target) => {
    return (
      target instanceof Element && target.hasAttribute('data-menu-keep-open')
    )
  })
}

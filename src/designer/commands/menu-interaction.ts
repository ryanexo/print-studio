export const MENU_KEEP_OPEN_CLASS = 'menu-interaction--keep-open'

export function shouldKeepMenuOpen(event: Event): boolean {
  return event.composedPath().some((target) => {
    return (
      target instanceof Element &&
      target.classList.contains(MENU_KEEP_OPEN_CLASS)
    )
  })
}

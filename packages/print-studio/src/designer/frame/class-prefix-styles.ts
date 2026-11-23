import { resolveClassPrefix } from '@/core/bem'

/** 将打包样式中的项目类和 TDesign 组件类切换到实例前缀。 */
export function prefixStyles(css: string, classPrefix: string): string {
  const prefix = resolveClassPrefix(classPrefix)
  return css.replace(/(?<!\\)\.(ps-|t-(?!icon(?:-|\b)))/g, () => `.${prefix}-`)
}

/** 同步开发环境中 Vite 注入的组件样式及其热更新。 */
export function mirrorDevelopmentStyles(
  owner: Document,
  classPrefix: string,
): () => void {
  const style = owner.createElement('style')
  owner.head.append(style)

  function sync(): void {
    const source = Array.from(
      owner.head.querySelectorAll<HTMLStyleElement>('style[data-vite-dev-id]'),
    )
      .filter((entry) =>
        entry.dataset.viteDevId
          ?.replaceAll('\\', '/')
          .includes('/print-studio/src/'),
      )
      .map((entry) => entry.textContent ?? '')
      .join('\n')
    const css = prefixStyles(source, classPrefix)
    if (style.textContent !== css) {
      style.textContent = css
    }
  }

  sync()
  const observer = new MutationObserver(sync)
  observer.observe(owner.head, {
    characterData: true,
    childList: true,
    subtree: true,
  })
  return () => {
    observer.disconnect()
    style.remove()
  }
}

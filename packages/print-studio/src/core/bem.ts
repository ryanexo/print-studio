/** 自定义类名与 TDesign 组件的默认前缀。 */
export const DEFAULT_CLASS_PREFIX = 'ps'

/** 校验并返回可用于 CSS 类名的前缀。 */
export function resolveClassPrefix(prefix = DEFAULT_CLASS_PREFIX): string {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(prefix)) {
    throw new Error(
      'classPrefix must use lowercase letters, digits and hyphens',
    )
  }
  return prefix
}

/**
 * 创建指定前缀的 BEM 类名生成器。
 *
 * @example
 * ```ts
 * const bem = createBem('panel', 'ps2')
 * bem() // ps2-panel
 * bem('title') // ps2-panel__title
 * bem('title', 'active') // ps2-panel__title--active
 * ```
 */
export function createBem(block: string, prefix = DEFAULT_CLASS_PREFIX) {
  const base = `${resolveClassPrefix(prefix)}-${block}`
  return (element?: string, modifier?: string): string => {
    const name = element ? `${base}__${element}` : base
    return modifier ? `${name}--${modifier}` : name
  }
}

/** 按实例前缀生成已声明的 BEM 类名。 */
export function prefixBem(name: string, prefix = DEFAULT_CLASS_PREFIX): string {
  return `${resolveClassPrefix(prefix)}-${name}`
}

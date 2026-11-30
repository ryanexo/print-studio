import type { InjectionKey } from 'vue'

import { inject } from 'vue'

import { DEFAULT_CLASS_PREFIX, prefixBem } from '../core/bem'

/** 设计器组件树共享的类名前缀。 */
export const ClassPrefixKey: InjectionKey<string> = Symbol('class-prefix')

/** 获取当前组件树的 BEM 类名生成方法。 */
export function useClassPrefix() {
  const prefix = inject(ClassPrefixKey, DEFAULT_CLASS_PREFIX)
  return (name: string): string => prefixBem(name, prefix)
}

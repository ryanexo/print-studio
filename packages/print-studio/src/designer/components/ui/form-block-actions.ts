import type { InjectionKey, Ref } from 'vue'

/** 当前表单区块标题栏的操作挂载点。 */
export const formBlockActionsKey: InjectionKey<
  Readonly<Ref<HTMLElement | null>>
> = Symbol('formBlockActions')

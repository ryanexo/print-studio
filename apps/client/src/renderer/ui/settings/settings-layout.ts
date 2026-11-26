import type { InjectionKey, Ref } from 'vue'

/** 设置区块提供的默认排版，设置项可独立覆盖。 */
export const settingsLayoutKey: InjectionKey<
  Readonly<Ref<'inline' | 'stacked'>>
> = Symbol('settings-layout')

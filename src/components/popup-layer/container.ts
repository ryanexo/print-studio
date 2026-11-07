import type { InjectionKey } from 'vue'

export const PopupContainerKey: InjectionKey<() => HTMLElement | undefined> =
  Symbol('popup-container')

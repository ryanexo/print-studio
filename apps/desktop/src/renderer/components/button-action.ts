import type { ButtonProps } from 'tdesign-vue-next'

/** 桌面按钮组的一项操作；保留 TDesign 按钮或链接的原生交互。 */
export interface ButtonAction extends Pick<
  ButtonProps,
  | 'disabled'
  | 'href'
  | 'icon'
  | 'loading'
  | 'size'
  | 'tag'
  | 'theme'
  | 'variant'
> {
  id: number | string
  onClick?: (event: MouseEvent) => Promise<unknown> | void
  text: string
  visible?: boolean
}

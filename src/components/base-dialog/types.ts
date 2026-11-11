import type { DialogCloseContext, DialogProps } from 'tdesign-vue-next'

export interface BaseDialogProps {
  beforeClose?: (context: DialogCloseContext) => boolean
  bodyPadding?: boolean
  cancelBtn?: DialogProps['cancelBtn']
  closable?: boolean
  closeOnEscKeydown?: boolean
  closeOnOverlayClick?: boolean
  confirmBtn?: DialogProps['confirmBtn']
  confirmLoading?: boolean
  confirmOnEnter?: boolean
  destroyOnClose?: boolean
  draggable?: boolean
  footer?: boolean
  height?: number | string
  title: string
  visible: boolean
  width?: number | string
  zIndex?: number
}

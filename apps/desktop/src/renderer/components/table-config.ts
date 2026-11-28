import type { TableProps } from 'tdesign-vue-next'

/** 所有客户端 TDesign 表格共享的基础交互与布局配置。 */
export const commonTableConfig = {
  bordered: false,
  hover: true,
  rowKey: 'id',
  stripe: false,
  tableLayout: 'fixed',
} satisfies Pick<
  TableProps,
  'bordered' | 'hover' | 'rowKey' | 'stripe' | 'tableLayout'
>

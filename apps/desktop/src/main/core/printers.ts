import type { PrinterInfo } from '../../shared/contracts'

/** 预览优先预选客户端默认项，用户仍可修改设备。 */
export function previewPrinter(
  printers: readonly PrinterInfo[],
  defaultPrinter: null | string,
): PrinterInfo | undefined {
  return (
    printers.find((printer) => printer.name === defaultPrinter) ??
    printers.find((printer) => printer.isDefault) ??
    printers[0]
  )
}

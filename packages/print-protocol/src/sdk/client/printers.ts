import type { PrinterInfo, PrintJob } from '../../protocol/print.js'
import type { PrintOptions } from './types.js'

/**
 * 关联桌面连接的打印机，可直接提交打印任务。
 *
 * @example
 * ```ts
 * await printers.find(/office/i)?.submit({ template, input })
 * ```
 */
export interface Printer extends PrinterInfo {
  /**
   * 向此打印机提交任务。
   *
   * @param options - 打印模板、输入数据及可选的份数和去重键。
   * @returns 已接收的任务快照。
   */
  submit(options: PrintOptions): Promise<PrintJob>
}

/**
 * 打印机列表，支持数组操作、按名称匹配及查找默认打印机。
 *
 * @example
 * ```ts
 * const defaultPrinter = printers.default()
 * const firstPrinter = printers.at(0)
 * ```
 */
export interface Printers extends Array<Printer> {
  /** 返回系统默认打印机；没有默认打印机时返回 `undefined`。 */
  default(): Printer | undefined
  /** 根据系统名称或显示名称匹配第一台打印机。 */
  find(pattern: RegExp): Printer | undefined
  /** 根据谓词查找第一台打印机。 */
  find<S extends Printer>(
    predicate: (value: Printer, index: number, obj: Printer[]) => value is S,
    thisArg?: unknown,
  ): S | undefined
  find(
    predicate: (value: Printer, index: number, obj: Printer[]) => unknown,
    thisArg?: unknown,
  ): Printer | undefined
  /** 按位置读取打印机，负数从末尾计算；位置越界时返回 `undefined`。 */
  index(index: number): Printer | undefined
}

/** 将协议打印机信息关联到所属连接的提交操作。 */
export function createPrinters(
  entries: PrinterInfo[],
  submit: (printerName: string, options: PrintOptions) => Promise<PrintJob>,
): Printers {
  const printers = entries.map((entry) => {
    const name = entry.name
    return {
      ...entry,
      submit(options: PrintOptions) {
        return submit(name, options)
      },
    }
  }) as Printers
  const find = Array.prototype.find

  Object.defineProperties(printers, {
    default: {
      value() {
        return find.call(printers, (printer: Printer) => printer.isDefault)
      },
    },
    find: {
      value(
        predicate:
          | ((printer: Printer, index: number, list: Printer[]) => unknown)
          | RegExp,
        thisArg?: unknown,
      ) {
        if (predicate instanceof RegExp) {
          const pattern = new RegExp(predicate.source, predicate.flags)
          return find.call(printers, (printer: Printer) => {
            pattern.lastIndex = 0
            if (pattern.test(printer.name)) {
              return true
            }
            pattern.lastIndex = 0
            return pattern.test(printer.displayName)
          })
        }
        return find.call(printers, predicate, thisArg)
      },
    },
    index: {
      value(index: number) {
        return printers.at(index)
      },
    },
  })
  return printers
}

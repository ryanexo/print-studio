import { execFile } from 'node:child_process'
import { win32 } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
type PrinterCommand = (file: string, args: string[]) => Promise<unknown>

/** 打开指定系统打印机的打印首选项。 */
export async function openPrinterPreferences(
  printerName: string,
  platform: NodeJS.Platform = process.platform,
  run: PrinterCommand = execute,
  systemRoot = process.env.SystemRoot,
): Promise<void> {
  if (platform !== 'win32') {
    throw new Error('Printer preferences are unavailable on this platform')
  }
  if (!systemRoot || !win32.isAbsolute(systemRoot)) {
    throw new Error('Windows system directory is unavailable')
  }
  const executable = win32.join(systemRoot, 'System32', 'rundll32.exe')
  const library = win32.join(systemRoot, 'System32', 'printui.dll')
  await run(executable, [`${library},PrintUIEntry`, '/e', '/n', printerName])
}

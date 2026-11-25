import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execute = promisify(execFile)

type PrintCommand = (
  command: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; timeout: number; windowsHide?: boolean },
) => Promise<{ stdout: string }>

/** 读取当前用户的系统默认打印机名称。 */
export async function getDefaultPrinter(
  platform: NodeJS.Platform = process.platform,
  run: PrintCommand = execute,
): Promise<string | undefined> {
  if (platform === 'win32') {
    const { stdout } = await run(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $ErrorActionPreference = "Stop"; (Get-CimInstance -ClassName Win32_Printer -Filter "Default = TRUE").Name',
      ],
      { timeout: 10000, windowsHide: true },
    )
    return stdout.trim() || undefined
  }

  if (platform === 'darwin' || platform === 'linux') {
    try {
      const { stdout } = await run('lpstat', ['-d'], {
        env: { ...process.env, LC_ALL: 'C' },
        timeout: 10000,
      })
      const match = /^system default destination:\s*(.+)$/m.exec(stdout)
      return match?.[1].trim() || undefined
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 1 &&
        (('stdout' in error &&
          typeof error.stdout === 'string' &&
          /no system default destination/i.test(error.stdout)) ||
          ('stderr' in error &&
            typeof error.stderr === 'string' &&
            /no system default destination/i.test(error.stderr)))
      ) {
        return undefined
      }
      throw error
    }
  }

  throw new Error(`Unsupported printer platform: ${platform}`)
}

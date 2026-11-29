import { describe, expect, it } from 'vitest'

import { resolvePortableExecutable } from '../main/application/portable-executable'

describe('Windows 便携启动器', () => {
  const executablePath = 'C:\\portable\\Print Studio.exe'

  it('使用打包启动器提供的绝对路径', () => {
    expect(
      resolvePortableExecutable({
        executablePath,
        isPackaged: true,
        platform: 'win32',
      }),
    ).toBe(executablePath)
  })

  it.each([undefined, '', 'Print Studio.exe'])(
    '忽略无法定位启动器的路径 %s',
    (path) => {
      expect(
        resolvePortableExecutable({
          executablePath: path,
          isPackaged: true,
          platform: 'win32',
        }),
      ).toBeUndefined()
    },
  )

  it.each([
    { isPackaged: false, platform: 'win32' },
    { isPackaged: true, platform: 'darwin' },
    { isPackaged: true, platform: 'linux' },
  ] as const)('忽略开发模式和其他平台的启动器路径 $platform', (options) => {
    expect(
      resolvePortableExecutable({ ...options, executablePath }),
    ).toBeUndefined()
  })
})

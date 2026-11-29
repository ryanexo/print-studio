import { describe, expect, it, vi } from 'vitest'

import { createLoginItem } from '../main/application/login-item'

describe('系统开机自启', () => {
  it('为 Windows 便携版读取和设置原始 exe 路径', () => {
    const app = {
      getLoginItemSettings: vi.fn().mockReturnValue({ openAtLogin: true }),
      isPackaged: true,
      setLoginItemSettings: vi.fn(),
    }
    const executable = 'C:\\portable\\Print Studio.exe'
    const login = createLoginItem(app, 'win32', executable)

    expect(login.current()).toBe(true)
    login.set(false)
    expect(app.getLoginItemSettings).toHaveBeenCalledWith({ path: executable })
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({
      openAtLogin: false,
      path: executable,
    })
  })

  it.each(['win32', 'darwin'] as const)(
    '在 %s 常规打包版使用默认自启项',
    (platform) => {
      const app = {
        getLoginItemSettings: vi.fn().mockReturnValue({ openAtLogin: false }),
        isPackaged: true,
        setLoginItemSettings: vi.fn(),
      }
      const login = createLoginItem(app, platform)

      expect(login.current()).toBe(false)
      login.set(true)
      expect(app.getLoginItemSettings).toHaveBeenCalledWith({})
      expect(app.setLoginItemSettings).toHaveBeenCalledWith({
        openAtLogin: true,
      })
    },
  )

  it.each([
    { isPackaged: false, platform: 'win32' },
    { isPackaged: true, platform: 'linux' },
  ] as const)(
    '在不支持的环境中禁用开机自启 $platform',
    ({ isPackaged, platform }) => {
      const app = {
        getLoginItemSettings: vi.fn().mockReturnValue({ openAtLogin: false }),
        isPackaged,
        setLoginItemSettings: vi.fn(),
      }
      const login = createLoginItem(app, platform)

      expect(login.current()).toBeNull()
      expect(() => login.set(true)).toThrow('当前运行环境不支持开机自启')
      expect(app.getLoginItemSettings).not.toHaveBeenCalled()
      expect(app.setLoginItemSettings).not.toHaveBeenCalled()
    },
  )
})

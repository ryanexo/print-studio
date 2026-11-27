import { Menu, nativeImage, Tray } from 'electron'

const printerIcon = [
  '................',
  '....########....',
  '....#......#....',
  '....#......#....',
  '..############..',
  '.##############.',
  '.###########.##.',
  '.##############.',
  '.###........###.',
  '.###.######.###.',
  '..##........##..',
  '....#......#....',
  '....#.####.#....',
  '....########....',
  '................',
  '................',
]

/** 管理系统托盘入口；启用失败不改变当前托盘状态。 */
export function createDesktopTray(options: { focus(): void; quit(): void }) {
  let tray: Tray | undefined

  /** 创建或释放托盘图标。 */
  function setEnabled(enabled: boolean): void {
    if (!enabled) {
      tray?.destroy()
      tray = undefined
    } else if (!tray) {
      const bitmap = Buffer.from(
        printerIcon.flatMap((row) =>
          [...row].flatMap((pixel) =>
            pixel === '#' ? [211, 118, 37, 255] : [0, 0, 0, 0],
          ),
        ),
      )
      const icon = nativeImage.createFromBitmap(bitmap, {
        height: 16,
        width: 16,
      })
      const next = new Tray(icon)
      try {
        next.setToolTip('Print Studio')
        next.setContextMenu(
          Menu.buildFromTemplate([
            { click: options.focus, label: '打开 Print Studio' },
            { type: 'separator' },
            { click: options.quit, label: '退出 Print Studio' },
          ]),
        )
        next.on('click', options.focus)
        tray = next
      } catch (error) {
        next.destroy()
        throw error
      }
    }
  }

  return {
    dispose: () => setEnabled(false),
    enabled: () => Boolean(tray),
    setEnabled,
  }
}

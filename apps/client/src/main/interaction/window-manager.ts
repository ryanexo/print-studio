import { BrowserWindow } from 'electron'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

import type {
  WindowOpenRequest,
  WindowState,
  WindowType,
} from '../../shared/interaction'

interface NativeWindowOptions extends Omit<WindowOpenRequest, 'type' | 'url'> {
  frame?: boolean
  javascript?: boolean
  maximizable?: boolean
  minHeight?: number
  minimizable?: boolean
  minWidth?: number
  modal?: boolean
  partition?: string
  preload?: 'desktop' | 'dialog' | 'page'
  resizable?: boolean
  reuse?: boolean
  show?: boolean
  type: WindowType
  url?: string
  useContentSize?: boolean
}

const windowPresets: Record<WindowType, Partial<NativeWindowOptions>> = {
  dialog: {
    height: 380,
    maximizable: false,
    minHeight: 200,
    minimizable: false,
    minWidth: 360,
    modal: true,
    show: false,
    useContentSize: true,
    width: 480,
  },
  drawer: { height: 700, resizable: false, width: 420 },
  hidden: { show: false },
  main: {
    frame: false,
    height: 900,
    minHeight: 600,
    minWidth: 960,
    width: 1440,
  },
  page: {
    height: 900,
    minHeight: 600,
    minWidth: 960,
    show: false,
    width: 1440,
  },
  popup: { height: 500, resizable: false, width: 400 },
  tool: { height: 700, show: false, width: 1000 },
}

interface WindowEntry {
  data?: Record<string, unknown>
  id: string
  type: WindowType
  url?: string
  window: BrowserWindow
}

/** 统一管理客户端窗口及其原生生命周期。 */
export function createWindowManager(root: string) {
  const entries = new Map<string, WindowEntry>()
  const opening = new Map<string, Promise<WindowState>>()
  const uiDirectory = resolve(root, 'dist', 'ui')

  function getNative(id: string): BrowserWindow | undefined {
    const window = entries.get(id)?.window
    return window && !window.isDestroyed() ? window : undefined
  }

  function create(options: NativeWindowOptions): BrowserWindow {
    if (!options.id) {
      throw new Error('Window ID is required')
    }
    const existing = getNative(options.id)
    if (existing) {
      if (options.singleton || options.reuse) {
        return existing
      }
      throw new Error(`Window already exists: ${options.id}`)
    }
    const defined = Object.fromEntries(
      Object.entries(options).filter(([, value]) => value !== undefined),
    ) as Partial<NativeWindowOptions>
    const settings = { ...windowPresets[options.type], ...defined }
    const parent = settings.parentId ? getNative(settings.parentId) : undefined
    if (settings.parentId && !parent) {
      throw new Error(`Parent window is unavailable: ${settings.parentId}`)
    }
    const window = new BrowserWindow({
      backgroundColor: settings.type === 'dialog' ? '#ffffff' : undefined,
      frame: settings.frame ?? true,
      height: settings.height,
      maximizable: settings.maximizable ?? true,
      minHeight: settings.minHeight,
      minimizable: settings.minimizable ?? true,
      minWidth: settings.minWidth,
      modal: settings.modal ?? false,
      parent,
      resizable: settings.resizable ?? true,
      show: settings.show ?? true,
      title: settings.title,
      useContentSize: settings.useContentSize ?? false,
      webPreferences: {
        additionalArguments:
          settings.preload === 'page'
            ? [
                `--desktop-theme-url=${pathToFileURL(join(uiDirectory, 'window-theme.css')).href}`,
                `--desktop-window-maximizable=${settings.maximizable ?? true}`,
                `--desktop-window-title=${encodeURIComponent(settings.title ?? '')}`,
              ]
            : [],
        contextIsolation: true,
        javascript: settings.javascript ?? true,
        nodeIntegration: false,
        partition: settings.partition,
        preload: settings.preload
          ? join(
              root,
              'dist',
              settings.preload === 'desktop'
                ? 'preload.cjs'
                : `${settings.preload}-preload.cjs`,
            )
          : undefined,
        sandbox: true,
      },
      width: settings.width,
    })
    entries.set(options.id, {
      data: options.data,
      id: options.id,
      type: options.type,
      window,
    })
    window.webContents.setWindowOpenHandler(() => {
      return { action: 'deny' }
    })
    window.on('closed', () => {
      if (entries.get(options.id)?.window === window) {
        entries.delete(options.id)
      }
    })
    return window
  }

  function snapshot(id: string): undefined | WindowState {
    const entry = entries.get(id)
    const window = getNative(id)
    if (!entry || !window) {
      return undefined
    }
    const [width, height] = window.getSize()
    return {
      focused: window.isFocused(),
      height,
      id,
      maximized: window.isMaximized(),
      minimized: window.isMinimized(),
      type: entry.type,
      visible: window.isVisible(),
      width,
    }
  }

  function requireWindow(id: string): BrowserWindow {
    const window = getNative(id)
    if (!window) {
      throw new Error(`Window is unavailable: ${id}`)
    }
    return window
  }

  return {
    close(id: string): void {
      requireWindow(id).close()
    },
    closeAll(filter: (id: string) => boolean = () => true): void {
      for (const entry of Array.from(entries.values()).reverse()) {
        if (filter(entry.id) && !entry.window.isDestroyed()) {
          entry.window.close()
        }
      }
    },
    create,
    destroy(id: string): void {
      requireWindow(id).destroy()
    },
    focus(id: string): void {
      requireWindow(id).focus()
    },
    get: snapshot,
    getAll(): WindowState[] {
      return Array.from(entries.keys()).flatMap((id) => {
        const state = snapshot(id)
        return state ? [state] : []
      })
    },
    getData(id: string): Record<string, unknown> | undefined {
      return entries.get(id)?.data
    },
    getNative,
    getPageSender(
      sender: Electron.WebContents,
      frame: Electron.WebFrameMain | null,
    ): string | undefined {
      for (const entry of entries.values()) {
        if (
          entry.id.startsWith('client:') &&
          entry.window.webContents === sender &&
          frame === sender.mainFrame &&
          frame?.url === entry.url &&
          !entry.window.isDestroyed()
        ) {
          return entry.id
        }
      }
      return undefined
    },
    hide(id: string): void {
      requireWindow(id).hide()
    },
    async open(
      options: WindowOpenRequest & { url: string },
    ): Promise<WindowState> {
      const pending = opening.get(options.id)
      if (pending) {
        if (!options.singleton && !options.reuse) {
          throw new Error(`Window already exists: ${options.id}`)
        }
        await pending
      }
      const operation = openWindow(options)
      opening.set(options.id, operation)
      try {
        return await operation
      } finally {
        if (opening.get(options.id) === operation) {
          opening.delete(options.id)
        }
      }
    },
    send(sourceId: string, targetId: string, data: unknown): void {
      if (!(targetId === 'main' || targetId.startsWith('client:'))) {
        throw new Error('Invalid message target')
      }
      const publicSource = sourceId.startsWith('client:')
        ? sourceId.slice(7)
        : sourceId
      requireWindow(targetId).webContents.send('window:message', {
        data,
        sourceId: publicSource,
      })
    },
    show(id: string): void {
      requireWindow(id).show()
    },
  }

  async function openWindow(
    options: WindowOpenRequest & { url: string },
  ): Promise<WindowState> {
    const candidate = resolve(uiDirectory, options.url)
    const path = relative(uiDirectory, candidate)
    if (
      !path ||
      path === '..' ||
      path.startsWith(`..${sep}`) ||
      isAbsolute(path) ||
      !path.endsWith('.html')
    ) {
      throw new Error('Invalid window URL')
    }
    const previous = getNative(options.id)
    const previousEntry = entries.get(options.id)
    if (
      previous &&
      (previousEntry?.url !== pathToFileURL(candidate).href ||
        previousEntry.type !== options.type)
    ) {
      throw new Error('Window ID belongs to a different page')
    }
    const window = create({
      ...options,
      frame: false,
      preload: 'page',
      show: false,
    })
    const entry = entries.get(options.id)
    if (!entry) {
      throw new Error('Window is unavailable')
    }
    if (!previous) {
      function publishState(): void {
        window.webContents.send('window:page-state', window.isMaximized())
      }
      window.on('maximize', publishState)
      window.on('unmaximize', publishState)
      try {
        entry.url = pathToFileURL(candidate).href
        window.webContents.on('will-navigate', (event) =>
          event.preventDefault(),
        )
        await window.loadFile(candidate)
      } catch (error) {
        window.destroy()
        throw error
      }
    } else {
      entry.data = options.data
      window.webContents.send('window:data', options.data)
    }
    if (options.show !== false) {
      window.show()
      window.focus()
    }
    const state = snapshot(options.id)
    if (!state) {
      throw new Error('Window closed while opening')
    }
    return state
  }
}

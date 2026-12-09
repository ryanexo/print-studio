import { BrowserWindow } from 'electron'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

import type {
  WindowOpenRequest,
  WindowState,
  WindowType,
} from '../../shared/interaction'
import type { DesktopIpcEvents } from '../../shared/ipc'
import type { WindowRole } from './window-registry'

import {
  canReadWindowPreferences,
  canReceiveWindowEvent,
  isManagedPageId,
  managedPages,
  windowRoles,
} from './window-registry'

interface NativeWindowOptions extends Omit<WindowOpenRequest, 'page' | 'type'> {
  maximizable?: boolean
  minHeight?: number
  minimizable?: boolean
  minWidth?: number
  modal?: boolean
  resizable?: boolean
  reuse?: boolean
  role: WindowRole
  show?: boolean
  type?: WindowType
  useContentSize?: boolean
}

const windowPresets: Record<WindowType, Partial<NativeWindowOptions>> = {
  drawer: { height: 700, resizable: false, width: 420 },
  hidden: { show: false },
  main: {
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

const attentionTopmostMs = 1_500

interface WindowEntry {
  data?: Record<string, unknown>
  id: string
  role: WindowRole
  type: WindowType
  url?: string
  window: BrowserWindow
}

/** 统一管理客户端窗口及其原生生命周期。 */
export function createWindowManager(root: string, developmentOrigin?: string) {
  const entries = new Map<string, WindowEntry>()
  const opening = new Map<string, Promise<WindowState>>()
  const attentionTimers = new WeakMap<BrowserWindow, NodeJS.Timeout>()
  const uiDirectory = resolve(root, 'dist', 'ui')
  let disposed = false

  /** 释放本管理器设置的临时置顶，不改变窗口本身的置顶配置。 */
  function clearAttention(window: BrowserWindow): void {
    const timer = attentionTimers.get(window)
    if (!timer) {
      return
    }
    clearTimeout(timer)
    attentionTimers.delete(window)
    if (!window.isDestroyed()) {
      window.setAlwaysOnTop(false)
    }
  }

  /** Windows 拒绝切换焦点时，短暂提升窗口层级而不持续抢占焦点。 */
  function raiseForAttention(window: BrowserWindow): void {
    const timer = attentionTimers.get(window)
    if (timer) {
      clearTimeout(timer)
    } else if (!window.isAlwaysOnTop()) {
      window.setAlwaysOnTop(true)
    } else {
      return
    }
    attentionTimers.set(
      window,
      setTimeout(() => clearAttention(window), attentionTopmostMs).unref(),
    )
  }

  /** 解析内置页面的固定入口，供加载和 IPC 校验共用。 */
  function getBuiltinPageUrl(role: 'print-preview' | 'workspace'): string {
    const { file } = windowRoles[role]
    return role === 'workspace' && developmentOrigin
      ? new URL(file, developmentOrigin).href
      : pathToFileURL(join(uiDirectory, file)).href
  }

  /** 仅允许已注册的开发窗口访问其入口和 Vite 同源资源。 */
  function allowsDevelopmentRequest(
    details: Pick<
      Electron.OnBeforeRequestListenerDetails,
      'resourceType' | 'url' | 'webContentsId'
    >,
  ): boolean {
    if (!developmentOrigin || details.webContentsId === undefined) {
      return false
    }
    for (const entry of entries.values()) {
      if (
        entry.role !== 'workspace' ||
        entry.window.isDestroyed() ||
        entry.window.webContents.id !== details.webContentsId
      ) {
        continue
      }
      if (details.resourceType === 'mainFrame') {
        return details.url === entry.url
      }
      if (details.resourceType === 'subFrame') {
        return false
      }
      const url = new URL(details.url)
      if (details.resourceType === 'webSocket' && url.protocol === 'ws:') {
        url.protocol = 'http:'
      }
      return url.origin === developmentOrigin
    }
    return false
  }

  function getSenderId(
    sender: Electron.WebContents,
    frame: Electron.WebFrameMain | null,
    allowed: (role: WindowRole) => boolean,
  ): string | undefined {
    for (const entry of entries.values()) {
      if (
        allowed(entry.role) &&
        entry.window.webContents === sender &&
        frame === sender.mainFrame &&
        frame?.url === entry.url &&
        !entry.window.isDestroyed()
      ) {
        return entry.id
      }
    }
    return undefined
  }

  function getNative(id: string): BrowserWindow | undefined {
    const window = entries.get(id)?.window
    return window && !window.isDestroyed() ? window : undefined
  }

  function create(options: NativeWindowOptions): BrowserWindow {
    if (disposed) {
      throw new Error('Window manager is disposed')
    }
    if (!options.id) {
      throw new Error('Window ID is required')
    }
    const existing = getNative(options.id)
    if (existing) {
      if (options.singleton || options.reuse) {
        const entry = entries.get(options.id)
        if (
          entry?.role !== options.role ||
          (options.type && entry.type !== options.type)
        ) {
          throw new Error('Window ID belongs to a different role')
        }
        return existing
      }
      throw new Error(`Window already exists: ${options.id}`)
    }
    const defined = Object.fromEntries(
      Object.entries(options).filter(([, value]) => value !== undefined),
    ) as Partial<NativeWindowOptions>
    const role = windowRoles[options.role]
    const type = role?.type ?? options.type
    if (
      !role ||
      !type ||
      (role.type && options.type && role.type !== options.type)
    ) {
      throw new Error('Invalid window role')
    }
    const settings = { ...windowPresets[type], ...defined, ...role, type }
    const parent = settings.parentId ? getNative(settings.parentId) : undefined
    if (settings.parentId && !parent) {
      throw new Error(`Parent window is unavailable: ${settings.parentId}`)
    }
    const window = new BrowserWindow({
      frame: settings.frame ?? true,
      height: settings.height,
      icon: join(root, 'dist', 'icon.png'),
      maximizable: settings.maximizable ?? true,
      minHeight: settings.minHeight,
      minimizable: settings.minimizable ?? true,
      minWidth: settings.minWidth,
      modal: settings.modal ?? false,
      movable: settings.movable ?? true,
      parent,
      resizable: settings.resizable ?? true,
      show: settings.show ?? true,
      title: settings.title,
      useContentSize: settings.useContentSize ?? false,
      webPreferences: {
        additionalArguments:
          settings.preload === 'page'
            ? [
                `--desktop-window-maximizable=${settings.maximizable ?? true}`,
                `--desktop-window-title=${encodeURIComponent(settings.title ?? '')}`,
              ]
            : [],
        contextIsolation: true,
        javascript: settings.javascript ?? true,
        nodeIntegration: false,
        partition: settings.partition,
        plugins: settings.plugins ?? false,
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
      role: options.role,
      type,
      url:
        options.role === 'workspace' || options.role === 'print-preview'
          ? getBuiltinPageUrl(options.role)
          : undefined,
      window,
    })
    window.webContents.setWindowOpenHandler(() => {
      return { action: 'deny' }
    })
    if (canReceiveWindowEvent(options.role, 'window:page-state')) {
      const publishState = () => {
        window.webContents.send('window:page-state', window.isMaximized())
      }
      window.on('maximize', publishState)
      window.on('unmaximize', publishState)
    }
    if (options.role === 'print-preview') {
      window.webContents.on('will-navigate', (event) => event.preventDefault())
      window.webContents.on('will-redirect', (event) => event.preventDefault())
    } else if (developmentOrigin && options.role === 'workspace') {
      window.webContents.on('will-redirect', (event) => event.preventDefault())
    }
    window.on('hide', () => clearAttention(window))
    window.on('minimize', () => clearAttention(window))
    window.on('closed', () => {
      clearAttention(window)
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
    allowsDevelopmentRequest,
    broadcast<Channel extends keyof DesktopIpcEvents>(
      channel: Channel,
      value: DesktopIpcEvents[Channel],
    ): void {
      for (const entry of entries.values()) {
        if (
          canReceiveWindowEvent(entry.role, channel) &&
          !entry.window.isDestroyed()
        ) {
          entry.window.webContents.send(channel, value)
        }
      }
    },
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
    async dispose(): Promise<void> {
      disposed = true
      const pending = Array.from(opening.values())
      for (const entry of Array.from(entries.values()).reverse()) {
        if (!entry.window.isDestroyed()) {
          entry.window.destroy()
        }
      }
      await Promise.allSettled(pending)
      entries.clear()
      opening.clear()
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
    getBuiltinPageUrl,
    getData(id: string): Record<string, unknown> | undefined {
      return entries.get(id)?.data
    },
    getNative,
    getPageSender(
      sender: Electron.WebContents,
      frame: Electron.WebFrameMain | null,
    ): string | undefined {
      const id = getSenderId(sender, frame, (role) => role === 'managed-page')
      return id?.startsWith('client:') ? id : undefined
    },
    getPreferenceSender(
      sender: Electron.WebContents,
      frame: Electron.WebFrameMain | null,
    ): string | undefined {
      return getSenderId(sender, frame, canReadWindowPreferences)
    },
    /** 只接受已登记预览页面的主 frame。 */
    getPrintPreviewSender(
      sender: Electron.WebContents,
      frame: Electron.WebFrameMain | null,
    ): string | undefined {
      return getSenderId(sender, frame, (role) => role === 'print-preview')
    },
    hide(id: string): void {
      requireWindow(id).hide()
    },
    async open(options: WindowOpenRequest): Promise<WindowState> {
      if (disposed) {
        throw new Error('Window manager is disposed')
      }
      const pending = opening.get(options.id)
      if (pending) {
        if (!options.singleton && !options.reuse) {
          throw new Error(`Window already exists: ${options.id}`)
        }
        await pending
        if (disposed) {
          throw new Error('Window manager is disposed')
        }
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
    /** 在已校验的页面自身窗口上执行标题栏操作。 */
    pageAction(id: string, action: unknown): void {
      const window = getNative(id)
      if (!window) {
        throw new Error('Window is unavailable')
      }
      if (action === 'close') {
        window.close()
      } else if (action === 'minimize' && window.isMinimizable()) {
        window.minimize()
      } else if (action === 'maximize' && window.isMaximizable()) {
        if (window.isMaximized()) {
          window.unmaximize()
        } else {
          window.maximize()
        }
      } else if (action !== 'minimize' && action !== 'maximize') {
        throw new Error('Invalid window action')
      }
    },
    /** 恢复、显示并聚焦窗口；等待用户确认的窗口可请求额外置前。 */
    present(id: string, attention = false): void {
      const window = requireWindow(id)
      if (window.isMinimized()) {
        window.restore()
      }
      window.show()
      if (attention) {
        window.moveTop()
      }
      window.focus()
      if (attention && process.platform === 'win32' && !window.isFocused()) {
        raiseForAttention(window)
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

  async function openWindow(options: WindowOpenRequest): Promise<WindowState> {
    if (!isManagedPageId(options.page)) {
      throw new Error('Invalid managed page')
    }
    const definition = managedPages[options.page]
    if (!definition.types.includes(options.type)) {
      throw new Error('Invalid managed window type')
    }
    const candidate = resolve(uiDirectory, definition.file)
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
      role: 'managed-page',
      show: false,
    })
    const entry = entries.get(options.id)
    if (!entry) {
      throw new Error('Window is unavailable')
    }
    if (!previous) {
      try {
        entry.url = pathToFileURL(candidate).href
        window.webContents.on('will-navigate', (event) =>
          event.preventDefault(),
        )
        await window.loadFile(candidate)
        if (disposed) {
          throw new Error('Window manager is disposed')
        }
      } catch (error) {
        if (!window.isDestroyed()) {
          window.destroy()
        }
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

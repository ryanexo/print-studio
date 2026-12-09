import type {
  DesktopUpdateHandlers,
  DesktopUpdateManifest,
  DesktopUpdateOfferResult,
} from '@printstack/bridge'

import {
  decodeDesktopUpdateManifest,
  UPDATE_APPROVAL_MS,
  UPDATE_CHUNK_BYTES,
} from '@printstack/bridge'
import { ProtocolError } from '@printstack/protocol'
import { randomBytes } from 'node:crypto'

import type {
  DesktopUpdateInstallResult,
  DesktopUpdateState,
} from '../../shared/update'

type UpdateHandlers = Required<DesktopUpdateHandlers>

const idleMs = 30_000
const maxTransferMs = 15 * 60_000

/** 主进程暂存的路径由宿主分配；不会经 IPC 或协议交给网页。 */
export interface StagedInstaller {
  append(bytes: Uint8Array, offset: number): Promise<void>
  check(manifest: DesktopUpdateManifest, signal: AbortSignal): Promise<boolean>
  launch(): Promise<void>
  remove(): Promise<void>
}

/** 签名验证、磁盘和生命周期交接由应用层注入。 */
interface DesktopUpdateOptions {
  createInstaller(): Promise<StagedInstaller>
  currentVersion: string
  log(error: unknown): void
  onOffer?(): void
  publish(): void
  requestInstall?(
    launch: (signal: AbortSignal) => Promise<void>,
  ): DesktopUpdateInstallResult
  verifyOffer?: (manifest: string, signature: string) => boolean
}

type ActiveUpdate = {
  cancel: AbortController
  cleanup?: Promise<void>
  deadline: number
  decide?: (approved: boolean) => void
  file?: StagedInstaller
  id: string
  io?: Promise<unknown>
  manifest: DesktopUpdateManifest
  origin: string
  phase: 'discarding' | 'installing' | 'offered' | 'ready' | 'receiving'
  received: number
  scope: symbol
  session: string
  timer?: ReturnType<typeof setTimeout>
}

/** 首版仅比较稳定版本；预发布安装可升级到同版本的稳定版。 */
function isNewer(next: string, current: string): boolean {
  const match =
    /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(current)
  if (!match) {
    return false
  }
  const installed = match.slice(1, 4).map(Number)
  const target = next.split('.').map(Number)
  for (let index = 0; index < 3; index++) {
    if (target[index] !== installed[index]) {
      return target[index] > installed[index]
    }
  }
  return Boolean(match[4])
}

/** 管理一个经本机批准的有界离线升级，不依赖 Electron 或公网。 */
export function createDesktopUpdate(options: DesktopUpdateOptions) {
  let current: ActiveUpdate | undefined
  let closed = false

  /** 通知失败不改变传输和授权结果。 */
  function publish(): void {
    try {
      options.publish()
    } catch (error) {
      options.log(error)
    }
  }

  /** 合并取消、超时和关闭路径；磁盘操作结束前保留资源占用。 */
  function discard(entry: ActiveUpdate): Promise<void> {
    if (entry.phase === 'discarding') {
      return entry.cleanup ?? Promise.resolve()
    }
    entry.phase = 'discarding'
    clearTimeout(entry.timer)
    entry.cancel.abort()
    entry.cleanup = Promise.resolve().then(async () => {
      try {
        if (entry.io) {
          try {
            await entry.io
          } catch {
            // 磁盘操作错误由请求处理器报告。
          }
        }
        await entry.file?.remove()
      } catch (error) {
        options.log(error)
        // 不再接受更新，避免清理失败导致不断堆积包。
        closed = true
      } finally {
        if (current === entry) {
          current = undefined
        }
        publish()
      }
    })
    publish()
    return entry.cleanup
  }

  /** 同时限制相邻分块间隔和整次上传时间。 */
  function arm(entry: ActiveUpdate, maxDelay: number): void {
    clearTimeout(entry.timer)
    entry.timer = setTimeout(
      () => void discard(entry),
      Math.max(0, Math.min(maxDelay, entry.deadline - Date.now())),
    )
    entry.timer.unref()
  }

  /** 在断线、主动取消和磁盘写入交错时，只公开仍然有效的结果。 */
  async function runTransferIo<T>(
    entry: ActiveUpdate,
    signal: AbortSignal,
    action: () => Promise<T>,
  ): Promise<T> {
    if (entry.io) {
      throw new ProtocolError(
        'SERVER_BUSY',
        'Installer transfer is busy',
        undefined,
        true,
      )
    }
    const abort = () => void discard(entry)
    signal.addEventListener('abort', abort, { once: true })
    try {
      signal.throwIfAborted()
      entry.cancel.signal.throwIfAborted()
      const io = action()
      entry.io = io
      const result = await io
      signal.throwIfAborted()
      entry.cancel.signal.throwIfAborted()
      return result
    } catch (error) {
      const canceled = signal.aborted || entry.cancel.signal.aborted
      void discard(entry)
      if (canceled) {
        throw new ProtocolError('REQUEST_CANCELLED')
      }
      throw error
    } finally {
      entry.io = undefined
      signal.removeEventListener('abort', abort)
    }
  }

  /** 读取令牌绑定的当前会话；重连或监听器替换不继承授权。 */
  function receiving(scope: symbol, session: string, id: string) {
    if (
      current?.phase !== 'receiving' ||
      current.scope !== scope ||
      current.session !== session ||
      current.id !== id ||
      !current.file
    ) {
      throw new ProtocolError(
        'INVALID_PARAMS',
        'Installer transfer is not active',
      )
    }
    return { entry: current, file: current.file }
  }

  /** 等待本机回应或会话取消，任何结束路径都解除审批订阅。 */
  function waitForApproval(
    entry: ActiveUpdate,
    stopped: AbortSignal,
  ): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const reject = () => entry.decide?.(false)
      entry.decide = (result) => {
        stopped.removeEventListener('abort', reject)
        entry.decide = undefined
        resolve(result)
      }
      stopped.addEventListener('abort', reject, { once: true })
      if (stopped.aborted) {
        reject()
        return
      }
      arm(entry, UPDATE_APPROVAL_MS)
      try {
        options.onOffer?.()
      } catch (error) {
        options.log(error)
      }
      publish()
    })
  }

  /** 验证签名时保留签名覆盖的原始清单文本。 */
  function verifyManifest({
    manifest,
    signature,
  }: Parameters<UpdateHandlers['update.check']>[0]) {
    const decoded = decodeDesktopUpdateManifest(manifest)
    if (!options.verifyOffer?.(manifest, signature)) {
      throw new ProtocolError('INVALID_PARAMS', 'Invalid update signature')
    }
    return decoded
  }

  /** 仅检查版本，不请求本地批准，也不占用传输槽。 */
  function check(
    params: Parameters<UpdateHandlers['update.check']>[0],
    { session, signal }: Parameters<UpdateHandlers['update.check']>[1],
  ) {
    if (!session.origin || closed) {
      throw new ProtocolError('METHOD_NOT_FOUND')
    }
    signal.throwIfAborted()
    const manifest = verifyManifest(params)
    return {
      available: isNewer(manifest.version, options.currentVersion),
      version: options.currentVersion,
    }
  }

  /** 在验证清单之后才请求本地批准，且只允许一个待批准候选。 */
  async function offer(
    scope: symbol,
    params: Parameters<UpdateHandlers['update.offer']>[0],
    { session, signal }: Parameters<UpdateHandlers['update.offer']>[1],
  ): Promise<DesktopUpdateOfferResult> {
    if (closed || !options.verifyOffer || !session.origin) {
      return { status: 'incompatible' }
    }
    signal.throwIfAborted()
    const manifest = verifyManifest(params)
    if (!isNewer(manifest.version, options.currentVersion)) {
      return { status: 'current' }
    }
    if (current) {
      throw new ProtocolError(
        'SERVER_BUSY',
        'Another update is pending',
        undefined,
        true,
      )
    }
    const entry: ActiveUpdate = {
      cancel: new AbortController(),
      deadline: Date.now() + UPDATE_APPROVAL_MS,
      id: randomBytes(16).toString('hex'),
      manifest,
      origin: session.origin,
      phase: 'offered',
      received: 0,
      scope,
      session: session.id,
    }
    const stopped = AbortSignal.any([entry.cancel.signal, signal])
    current = entry
    const approved = await waitForApproval(entry, stopped)
    if (!approved || stopped.aborted) {
      await discard(entry)
      return { status: 'declined' }
    }
    entry.phase = 'receiving'
    entry.deadline = Date.now() + maxTransferMs
    arm(entry, idleMs)
    await runTransferIo(entry, signal, async () => {
      entry.file = await options.createInstaller()
    })
    entry.cancel.signal.throwIfAborted()
    publish()
    return { status: 'accepted', transferId: entry.id }
  }

  /** 只写入当前连续分块，并限制进度通知频率。 */
  async function append(
    scope: symbol,
    {
      bytes,
      offset,
      transferId,
    }: Parameters<UpdateHandlers['update.append']>[0],
    { session, signal }: Parameters<UpdateHandlers['update.append']>[1],
  ): Promise<{ offset: number }> {
    const { entry, file } = receiving(scope, session.id, transferId)
    const block = Buffer.from(bytes, 'base64')
    const { size } = entry.manifest
    if (
      offset !== entry.received ||
      block.length === 0 ||
      block.length > UPDATE_CHUNK_BYTES ||
      offset + block.length > size
    ) {
      throw new ProtocolError('INVALID_PARAMS', 'Invalid installer chunk')
    }
    const previous = Math.floor((entry.received * 100) / size)
    await runTransferIo(entry, signal, () => file.append(block, offset))
    entry.cancel.signal.throwIfAborted()
    entry.received += block.length
    arm(entry, idleMs)
    if (Math.floor((entry.received * 100) / size) !== previous) {
      publish()
    }
    return { offset: entry.received }
  }

  /** 只有当前上传会话可撤回未完成的传输。 */
  async function cancel(
    scope: symbol,
    { transferId }: Parameters<UpdateHandlers['update.cancel']>[0],
    { session }: Parameters<UpdateHandlers['update.cancel']>[1],
  ): Promise<Record<string, never>> {
    const { entry } = receiving(scope, session.id, transferId)
    await discard(entry)
    return {}
  }

  /** 全部字节已落盘且摘要匹配后，才允许本地发起安装。 */
  async function finish(
    scope: symbol,
    { transferId }: Parameters<UpdateHandlers['update.finish']>[0],
    { session, signal }: Parameters<UpdateHandlers['update.finish']>[1],
  ): Promise<Record<string, never>> {
    const { entry, file } = receiving(scope, session.id, transferId)
    if (entry.received !== entry.manifest.size) {
      throw new ProtocolError('INVALID_PARAMS', 'Installer is incomplete')
    }
    const verified = await runTransferIo(entry, signal, () =>
      file.check(
        entry.manifest,
        AbortSignal.any([signal, entry.cancel.signal]),
      ),
    )
    entry.cancel.signal.throwIfAborted()
    if (!verified) {
      await discard(entry)
      throw new ProtocolError(
        'INVALID_PARAMS',
        'Installer digest does not match the signed manifest',
      )
    }
    clearTimeout(entry.timer)
    entry.phase = 'ready'
    publish()
    return {}
  }

  return {
    /** 绑定一个监听器代际；不允许通过网页直接批准或安装。 */
    bind() {
      if (!options.verifyOffer || closed) {
        return undefined
      }
      const scope = Symbol()
      let listening = true
      const handlers: UpdateHandlers = {
        'update.append': (params, context) => append(scope, params, context),
        'update.cancel': (params, context) => cancel(scope, params, context),
        'update.check': (params, context) => {
          if (!listening) {
            throw new ProtocolError('METHOD_NOT_FOUND')
          }
          return check(params, context)
        },
        'update.finish': (params, context) => finish(scope, params, context),
        'update.offer': (params, context) =>
          listening
            ? offer(scope, params, context)
            : { status: 'incompatible' },
      }
      return {
        /** 监听器关闭会回收所属代际尚未完成的传输。 */
        async close() {
          listening = false
          if (
            current?.scope === scope &&
            (current.phase === 'offered' ||
              current.phase === 'receiving' ||
              current.phase === 'discarding')
          ) {
            await discard(current)
          }
        },
        /** 物理连接关闭后立即清理尚未结束的会话上传。 */
        disconnect(session: string): void {
          if (
            current?.scope === scope &&
            current.session === session &&
            (current.phase === 'offered' || current.phase === 'receiving')
          ) {
            void discard(current)
          }
        },
        handlers,
      }
    },
    /** 进程退出时清除未交给安装器的暂存文件。 */
    async close(): Promise<void> {
      closed = true
      if (current && current.phase !== 'installing') {
        await discard(current)
      }
    },
    /** 本地工作区回应某个尚未失效的更新提议。 */
    decide(id: string, approved: boolean): void {
      if (current?.phase === 'offered' && current.id === id) {
        current.decide?.(approved)
      }
    },
    /** 本地工作区放弃已验证的安装包。 */
    async dismiss(id: string): Promise<void> {
      if (current?.phase === 'ready' && current.id === id) {
        await discard(current)
      }
    },
    /** 仅在本地确认后交给退出流程，交接时对同一文件再次核验。 */
    install(id: string): DesktopUpdateInstallResult {
      const entry = current
      const { requestInstall } = options
      if (
        closed ||
        !requestInstall ||
        entry?.phase !== 'ready' ||
        entry.id !== id ||
        !entry.file
      ) {
        return 'unavailable'
      }
      const file = entry.file
      entry.phase = 'installing'
      let result: DesktopUpdateInstallResult
      try {
        result = requestInstall(async (signal) => {
          try {
            if (!(await file.check(entry.manifest, signal))) {
              throw new Error('暂存安装包校验失败')
            }
            signal.throwIfAborted()
            await file.launch()
          } catch (error) {
            await discard(entry)
            throw error
          }
        })
      } catch (error) {
        entry.phase = 'ready'
        throw error
      }
      if (result !== 'started') {
        entry.phase = 'ready'
      }
      publish()
      return result
    },
    /** 返回可显示的状态快照，省略授权令牌以外的主进程内部数据。 */
    state(): DesktopUpdateState {
      if (!options.verifyOffer || closed) {
        return { phase: 'disabled' }
      }
      if (!current || current.phase === 'discarding') {
        return { phase: 'idle' }
      }
      const {
        id,
        manifest: { size, version },
        origin,
        phase,
        received,
      } = current
      switch (phase) {
        case 'offered':
          return { id, origin, phase, size, version }
        case 'ready':
          return {
            canInstall: Boolean(options.requestInstall),
            id,
            phase,
            version,
          }
        case 'receiving':
          return { phase, received, size, version }
        default:
          return { id, phase, version }
      }
    },
  }
}

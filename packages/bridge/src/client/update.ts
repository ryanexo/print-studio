import { ProtocolError } from '@printstack/protocol'

import type {
  DesktopUpdateCheckResult,
  desktopUpdateContract,
  DesktopUpdateOffer,
  DesktopUpdateOfferResult,
} from '../contracts'
import type { createPrintSession } from './session'

import {
  decodeDesktopUpdateManifest,
  UPDATE_APPROVAL_MS,
  UPDATE_CHUNK_BYTES,
} from '../contracts'
import { encodeBase64 } from './base64'
import { failure } from './error'

/** 控制上传及其进度回调；安装必须在 Desktop 本地确认。 */
export interface DesktopUpdateUploadOptions {
  onProgress?: (receivedBytes: number, totalBytes: number) => void
  signal?: AbortSignal
}

/** `ready` 表示包已验证、等待本机确认安装。 */
export type DesktopUpdateUploadResult =
  | Exclude<DesktopUpdateOfferResult, { status: 'accepted' }>
  | { status: 'ready' }

type UpdateMethod = keyof typeof desktopUpdateContract.methods

/** 通过同一个已配对连接提议并上传离线更新包。 */
export function createUpdateClient(
  session: Pick<ReturnType<typeof createPrintSession>, 'openSession'>,
) {
  return {
    async check(
      offer: DesktopUpdateOffer,
      options: Pick<DesktopUpdateUploadOptions, 'signal'> = {},
    ): Promise<DesktopUpdateCheckResult> {
      try {
        const connection = await session.openSession<UpdateMethod>(
          options.signal,
        )
        return await connection.request('update.check', offer, {
          signal: options.signal,
        })
      } catch (error) {
        throw failure(error)
      }
    },
    async upload(
      offer: DesktopUpdateOffer,
      installer: Blob,
      options: DesktopUpdateUploadOptions = {},
    ): Promise<DesktopUpdateUploadResult> {
      const { onProgress, signal } = options
      let transferId: string | undefined
      let connection:
        | Awaited<ReturnType<typeof session.openSession<UpdateMethod>>>
        | undefined
      try {
        const { size } = decodeDesktopUpdateManifest(offer.manifest)
        if (installer.size !== size) {
          throw new ProtocolError(
            'INVALID_PARAMS',
            'Installer size does not match the manifest',
          )
        }
        connection = await session.openSession<UpdateMethod>(signal)
        const result = await connection.request('update.offer', offer, {
          signal,
          timeoutMs: UPDATE_APPROVAL_MS + 15_000,
        })
        if (result.status !== 'accepted') {
          return result
        }
        transferId = result.transferId
        for (let offset = 0; offset < size;) {
          if (signal?.aborted) {
            throw new ProtocolError('REQUEST_CANCELLED')
          }
          const end = Math.min(offset + UPDATE_CHUNK_BYTES, size)
          const bytes = encodeBase64(
            new Uint8Array(await installer.slice(offset, end).arrayBuffer()),
          )
          const progress = await connection.request(
            'update.append',
            { bytes, offset, transferId },
            { signal },
          )
          if (progress.offset !== end) {
            throw new ProtocolError(
              'INVALID_REQUEST',
              'Unexpected installer offset',
            )
          }
          offset = end
          onProgress?.(offset, size)
        }
        await connection.request('update.finish', { transferId }, { signal })
        return { status: 'ready' }
      } catch (error) {
        if (transferId) {
          // 连接已断开时由宿主租约回收；这里保留原始上传错误。
          void connection
            ?.request('update.cancel', { transferId }, { timeoutMs: 3000 })
            .catch(() => undefined)
        }
        throw failure(error)
      }
    },
  }
}

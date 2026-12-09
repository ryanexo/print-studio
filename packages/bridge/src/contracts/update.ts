import { empty, integer, invalid, record, text } from './decode'
import { method } from './method'

/** Windows NSIS 离线更新使用的产品标识。 */
export const DESKTOP_UPDATE_PRODUCT = 'org.printstack.studio.client'
/** 单个离线安装器的最大字节数。 */
export const MAX_UPDATE_BYTES = 512 * 1024 * 1024
/** 单个分块在 Base64 编码前的最大字节数。 */
export const UPDATE_CHUNK_BYTES = 256 * 1024
/** 本地批准候选更新的时间窗口。 */
export const UPDATE_APPROVAL_MS = 120_000

/** 已签名的 Windows x64 安装包描述；版本为稳定版三段版本号。 */
export interface DesktopUpdateManifest {
  arch: 'x64'
  platform: 'win32'
  product: typeof DESKTOP_UPDATE_PRODUCT
  schema: 1
  sha512: string
  size: number
  version: string
}

/** `manifest` 为签名覆盖的原始 UTF-8 JSON，`signature` 为 Ed25519 的 Base64 签名。 */
export interface DesktopUpdateOffer {
  manifest: string
  signature: string
}

/** 更新提议的处理结果；只有本机用户批准后才发放上传标识。 */
export type DesktopUpdateOfferResult =
  | { status: 'accepted'; transferId: string }
  | { status: 'current' | 'declined' | 'incompatible' }

/** 已连接的桌面客户端版本与已验签候选的升级判断。 */
export interface DesktopUpdateCheckResult {
  available: boolean
  version: string
}

/** 解析版本 1 更新清单；调用方仍须对原始文本验签。 */
export function decodeDesktopUpdateManifest(
  manifest: string,
): DesktopUpdateManifest {
  let value: unknown
  try {
    value = JSON.parse(text(manifest, 1, 2048))
  } catch {
    return invalid()
  }
  const { arch, platform, product, schema, sha512, size, version } =
    record(value)
  if (
    arch !== 'x64' ||
    platform !== 'win32' ||
    product !== DESKTOP_UPDATE_PRODUCT ||
    schema !== 1 ||
    typeof sha512 !== 'string' ||
    !/^[a-f0-9]{128}$/.test(sha512) ||
    typeof version !== 'string' ||
    !/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(
      version,
    )
  ) {
    return invalid()
  }
  return {
    arch,
    platform,
    product,
    schema,
    sha512,
    size: integer(size, 1, MAX_UPDATE_BYTES),
    version,
  }
}

function offer(value: unknown): DesktopUpdateOffer {
  const data = record(value)
  const manifest = text(data.manifest, 1, 2048)
  const signature = text(data.signature, 88, 88)
  if (!/^[A-Za-z0-9+/]{85}[AQgw]==$/.test(signature)) {
    return invalid()
  }
  return { manifest, signature }
}

function transferId(value: unknown): string {
  const id = text(value, 32, 32)
  return /^[a-f0-9]{32}$/.test(id) ? id : invalid()
}

function transfer(value: unknown) {
  return { transferId: transferId(record(value).transferId) }
}

function offerResult(value: unknown): DesktopUpdateOfferResult {
  const data = record(value)
  switch (data.status) {
    case 'accepted':
      return { status: 'accepted', transferId: transferId(data.transferId) }
    case 'current':
    case 'declined':
    case 'incompatible':
      return { status: data.status }
    default:
      return invalid()
  }
}

function chunk(value: unknown) {
  const data = record(value)
  const bytes = text(data.bytes, 4, Math.ceil(UPDATE_CHUNK_BYTES / 3) * 4)
  if (bytes.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(bytes)) {
    return invalid()
  }
  const padding = bytes.endsWith('==') ? 2 : Number(bytes.endsWith('='))
  if ((bytes.length / 4) * 3 - padding > UPDATE_CHUNK_BYTES) {
    return invalid()
  }
  return {
    bytes,
    offset: integer(data.offset, 0, MAX_UPDATE_BYTES - 1),
    transferId: transferId(data.transferId),
  }
}

/** 可选的离线升级扩展；仅已认证的网页可提交清单和包，不提供安装操作。 */
export const desktopUpdateContract = Object.freeze({
  events: Object.freeze({}),
  id: 'update',
  methods: Object.freeze({
    'update.append': method(chunk, (value) => {
      return { offset: integer(record(value).offset, 1, MAX_UPDATE_BYTES) }
    }),
    'update.cancel': method(transfer, empty),
    'update.check': method(offer, (value): DesktopUpdateCheckResult => {
      const { available, version } = record(value)
      if (typeof available !== 'boolean') {
        return invalid()
      }
      return { available, version: text(version, 1, 128) }
    }),
    'update.finish': method(transfer, empty),
    'update.offer': method(offer, offerResult),
  }),
  version: 1,
})

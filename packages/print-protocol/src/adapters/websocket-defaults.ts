/** WebSocket 发现路径，协议版本通过 hello 校验。 */
import { DEFAULT_SERVICE_LIMITS } from '../protocol/limits.js'

export const SOCKET_PATH = '/v1'
/** 桌面客户端默认监听地址。 */
export const DEFAULT_HOST = '127.0.0.1'
/** 桌面客户端默认监听端口。 */
export const DEFAULT_PORT = 17890
/** 浏览器 SDK 默认连接地址。 */
export const DEFAULT_URL = `ws://${DEFAULT_HOST}:${DEFAULT_PORT}${SOCKET_PATH}`

/** 默认单条消息上限，以字节计。 */
export const MAX_MESSAGE_BYTES = DEFAULT_SERVICE_LIMITS.maxMessageBytes

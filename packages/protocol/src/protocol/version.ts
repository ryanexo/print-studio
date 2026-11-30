/** 当前线上协议版本；握手中双方必须包含同一版本。 */
export const PROTOCOL_VERSION = 3
/**
 * 本实现支持的线上协议版本列表；用于构造握手请求与校验对端版本。
 *
 * @example
 * ```ts
 * if (!SUPPORTED_PROTOCOL_VERSIONS.includes(offeredProtocol)) {
 *   throw new ProtocolError('PROTOCOL_MISMATCH')
 * }
 * ```
 */
export const SUPPORTED_PROTOCOL_VERSIONS: readonly number[] = Object.freeze([
  PROTOCOL_VERSION,
])

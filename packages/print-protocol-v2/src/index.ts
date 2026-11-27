export type {
  Decoder,
  EventContract,
  ExtensionContract,
  MethodAccess,
  MethodContract,
} from './protocol/contract.js'
export { unknownValue, validateExtension } from './protocol/contract.js'
export {
  classifyMessage,
  parseControl,
  parseEvent,
  parseRequest,
  parseResponse,
} from './protocol/envelope.js'
export { ProtocolError } from './protocol/errors.js'
export type { ProtocolErrorCode } from './protocol/errors.js'
export { decodeWireLimits, DEFAULT_SERVICE_LIMITS } from './protocol/limits.js'
export type { WireLimits } from './protocol/limits.js'
export {
  PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from './protocol/version.js'
export { createLoopbackPair } from './transport/loopback.js'
export type {
  OpenTransport,
  TextTransport,
  TransportClose,
  TransportListener,
} from './transport/types.js'

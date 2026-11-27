/**
 * 连接关闭的原因。关闭连接时由适配器映射到具体传输，连接终止时由适配器从传输还原。
 */
export interface TransportClose {
  /** `protocol` 表示消息不符合协议，`policy` 表示策略拒绝，`internal` 表示内部故障。 */
  kind: 'internal' | 'policy' | 'protocol'
  /** 传给对端或从对端收到的原因说明；不要包含内部堆栈或凭据。 */
  message: string
}

/** 接收文本消息，并在连接终止时释放对应会话。 */
export interface TransportListener {
  /**
   * 通知连接已终止。
   *
   * @param reason - 对端或传输给出的关闭原因；没有可报告的原因时省略。
   */
  close(reason?: TransportClose): void
  /**
   * 交付一条完整的文本消息。
   *
   * @param text - 收到的消息原文，由运行时解码。
   */
  message(text: string): void
}

/**
 * 一条已建立的双向文本连接。
 *
 * 每条连接允许一位订阅者，通知在订阅返回后开始；`send` 在传输关闭或
 * 发送缓冲超限时必须抛出异常，发送缓冲须有界。平台传输经适配器桥接到本接口。
 *
 * @example
 * ```ts
 * const unsubscribe = transport.subscribe({
 *   message: (text) => runtime.receive(text),
 *   close: (reason) => runtime.cleanup(reason),
 * })
 * ```
 */
export interface TextTransport {
  /**
   * 关闭此连接。
   *
   * @param reason - 可选的关闭类别和原因，由适配器映射到具体传输。
   */
  close(reason?: TransportClose): void
  /**
   * 向对端发送一条完整的文本消息。传输关闭或发送缓冲超限时必须抛出异常，发送缓冲须有界。
   *
   * @param text - 已序列化的消息。
   */
  send(text: string): void
  /**
   * 注册此连接的唯一监听器。
   *
   * @param listener - 接收消息和关闭通知的回调集合。
   * @returns 解除订阅函数，用于会话清理。
   */
  subscribe(listener: TransportListener): () => void
}

/**
 * 为每次连接尝试打开一条文本连接。适配器应响应中止信号并清理尚未打开的连接。
 *
 * @param signal - 本次打开操作的中止信号。
 * @returns 在连接可收发消息时兑现，失败或中止时拒绝。
 * @example
 * ```ts
 * const open: OpenTransport = async () => {
 *   const pair = createLoopbackPair()
 *   return pair.client
 * }
 * ```
 */
export type OpenTransport = (signal: AbortSignal) => Promise<TextTransport>

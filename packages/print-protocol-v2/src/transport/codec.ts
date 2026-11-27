/** 消息编解码接口；运行时只面向此接口，默认实现为 JSON 文本。 */
export interface Codec {
  /**
   * 将传输文本解码为帧对象。
   *
   * @param text - 传输文本。
   * @returns 解码后的值。
   * @throws 无法解码时抛出错误，由调用方按协议违规处理。
   */
  decode(text: string): unknown
  /**
   * 将已构造的帧序列化为传输文本。
   *
   * @param value - 帧对象。
   * @returns 传输文本。
   * @throws 无法序列化时抛出错误，由调用方转为本地错误或协议违规。
   */
  encode(value: unknown): string
}

/** 默认 JSON 编解码器。 */
export const jsonCodec: Codec = {
  decode: (text: string) => JSON.parse(text),
  encode: (value: unknown) => JSON.stringify(value),
}

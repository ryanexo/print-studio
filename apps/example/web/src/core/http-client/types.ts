export interface HttpResponse<T = unknown> {
  code: string
  data?: T
  msg: string
}

declare module 'axios' {
  interface AxiosRequestConfig {
    /**
     * 请求成功时弹出自定义消息，为 true 时使用内置提示，默认 undefined 不弹出消息
     */
    successMessage?: string | true
    /**
     * 是否解包 JSON 响应 .data 至 AxiosResponse.data 中，默认为 true
     */
    unwrapResponse?: boolean
  }
}

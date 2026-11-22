import type { PluginDefinition, PluginManifest } from './types'

/** 创建沙箱插件的选项。 */
export interface SandboxedPluginOptions {
  /** 插件清单。 */
  manifest: PluginManifest
  /** 等待沙箱模块就绪的超时（ms）；缺省 `10000`。 */
  timeoutMs?: number
  /** 宿主显式选择的模块地址；模块在 opaque-origin iframe 内执行。 */
  url: string
}

/**
 * 创建隔离插件：模块加载到 opaque-origin iframe 中执行，只通过结构化消息
 * 注册命令、执行清单授权的命令和访问文档快照。
 *
 * 沙箱内模块的 `setup`（或 `default` 导出）接收受限于 `{ commands.register,
 * commands.execute, document.getDocument }` 的 API 对象。
 *
 * @param options - 清单、模块地址与超时配置。
 * @returns 插件定义，经 `plugins.use` 安装启用。
 *
 * @example
 * ```ts
 * const sandboxed = createSandboxedPlugin({
 *   manifest: { apiVersion: '1.0', id: 'my-company:sandbox', version: '1.0.0', permissions: ['commands'] },
 *   url: 'https://cdn.example.com/plugin.mjs',
 * })
 * await studio.use(sandboxed)
 * ```
 */
export function createSandboxedPlugin(
  options: SandboxedPluginOptions,
): PluginDefinition {
  const url = new URL(options.url, globalThis.location?.href)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Sandbox plugins require an HTTP module URL')
  }
  return {
    manifest: options.manifest,
    async setup(context) {
      const frame = document.createElement('iframe')
      frame.hidden = true
      frame.sandbox.add('allow-scripts')
      frame.referrerPolicy = 'no-referrer'
      const channel = new MessageChannel()
      const pending = new Map<
        string,
        { reject(error: unknown): void; resolve(value: unknown): void }
      >()
      let sequence = 0
      let resolveReady: () => void = () => {}
      let rejectReady: (error: unknown) => void = () => {}
      const ready = new Promise<void>((resolve, reject) => {
        resolveReady = resolve
        rejectReady = reject
      })
      const timer = setTimeout(
        () =>
          rejectReady(
            new Error(`Sandbox plugin timed out: ${context.pluginId}`),
          ),
        options.timeoutMs ?? 10000,
      )
      context.onDispose(() => {
        clearTimeout(timer)
        rejectReady(new DOMException('Plugin unloaded', 'AbortError'))
        for (const request of pending.values()) {
          request.reject(new DOMException('Plugin unloaded', 'AbortError'))
        }
        pending.clear()
        channel.port1.close()
        frame.remove()
      })
      function reply(id: string, value?: unknown, error?: unknown): void {
        channel.port1.postMessage({
          error: error ? String(error) : undefined,
          id,
          type: 'reply',
          value,
        })
      }
      function invoke(command: string, args: unknown[]): Promise<unknown> {
        const id = String(++sequence)
        return new Promise((resolve, reject) => {
          pending.set(id, { reject, resolve })
          channel.port1.postMessage({ args, command, id, type: 'invoke' })
        })
      }
      channel.port1.onmessage = (event: MessageEvent<unknown>) => {
        const message = event.data
        if (!message || typeof message !== 'object' || !('type' in message)) {
          return
        }
        if (message.type === 'ready') {
          clearTimeout(timer)
          resolveReady()
          return
        }
        if (message.type === 'failed') {
          rejectReady(new Error('Sandbox module failed to load'))
          return
        }
        if (!('id' in message) || typeof message.id !== 'string') {
          return
        }
        const id = message.id
        if (message.type === 'result') {
          const request = pending.get(id)
          pending.delete(id)
          if ('error' in message && message.error) {
            request?.reject(new Error(String(message.error)))
          } else {
            request?.resolve('value' in message ? message.value : undefined)
          }
          return
        }
        try {
          if (
            message.type === 'command' &&
            'command' in message &&
            typeof message.command === 'string' &&
            'title' in message &&
            typeof message.title === 'string'
          ) {
            const command = message.command
            context.commands.register({
              id: command,
              run: (_ctx, ...args) => invoke(command, args),
              title: message.title,
            })
            reply(id)
          } else if (message.type === 'document:get') {
            reply(id, context.document.getDocument())
          } else if (
            message.type === 'execute' &&
            'command' in message &&
            typeof message.command === 'string'
          ) {
            const args =
              'args' in message && Array.isArray(message.args)
                ? message.args
                : []
            void context.commands.execute(message.command, ...args).then(
              (value) => reply(id, value),
              (error: unknown) => reply(id, undefined, error),
            )
          } else {
            throw new Error('Unsupported sandbox request')
          }
        } catch (error) {
          reply(id, undefined, error)
          rejectReady(error)
          void context.errors.capture(error, { source: 'plugin.sandbox' })
        }
      }
      const bootstrap = `
        addEventListener('message', async function connect(event) {
          if (!event.ports[0]) {
            return;
          }
          removeEventListener('message', connect);
          const port = event.ports[0];
          const calls = new Map();
          const commands = new Map();
          let sequence = 0;

          function request(type, data = {}) {
            const id = String(++sequence);
            return new Promise((resolve, reject) => {
              calls.set(id, { resolve, reject });
              port.postMessage({ type, id, ...data });
            });
          }

          port.onmessage = async ({ data }) => {
            if (data.type === 'reply') {
              const call = calls.get(data.id);
              calls.delete(data.id);
              if (data.error) {
                call?.reject(new Error(data.error));
              } else {
                call?.resolve(data.value);
              }
            }
            if (data.type === 'invoke') {
              try {
                const value = await commands.get(data.command)?.(...data.args);
                port.postMessage({ type: 'result', id: data.id, value });
              } catch (error) {
                port.postMessage({
                  type: 'result',
                  id: data.id,
                  error: String(error)
                });
              }
            }
          };

          const api = Object.freeze({
            commands: Object.freeze({
              async register(definition) {
                commands.set(definition.id, definition.run);
                await request('command', {
                  command: definition.id,
                  title: definition.title
                });
              },
              execute(command, ...args) {
                return request('execute', { command, args });
              }
            }),
            document: Object.freeze({
              getDocument() {
                return request('document:get');
              }
            }),
          });

          try {
            const module = await import(event.data.url);
            await (module.default ?? module.setup)(api);
            port.postMessage({ type: 'ready' });
          } catch (error) {
            port.postMessage({ type: 'failed', error: String(error) });
          }
        });`
      frame.srcdoc =
        "<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' http: https:; connect-src 'none'; img-src 'none'; style-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'\"><script>" +
        bootstrap +
        '</script>'
      frame.addEventListener(
        'load',
        () => {
          frame.contentWindow?.postMessage({ url: url.href }, '*', [
            channel.port2,
          ])
        },
        { once: true },
      )
      document.body.appendChild(frame)
      await ready
    },
  }
}

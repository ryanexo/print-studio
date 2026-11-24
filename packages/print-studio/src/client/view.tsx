import { defineComponent, onBeforeUnmount, onMounted, ref, render } from 'vue'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { trans } from '@/locales/runtime'

import type { ConnectionViewHandle, ConnectionViewOptions } from './connection'
import type { PrinterInfo } from './contracts'
import type { createDesktopClient } from './transport'

import { connectionStateLabel } from './labels'

type Client = ReturnType<typeof createDesktopClient>

const styles = `
  :host { all: initial; display: block; }
  .ps-connection, .ps-connection * { box-sizing: border-box; }
  .ps-connection { color: #1d2420; font: 14px/1.5 system-ui, sans-serif; }
  .ps-connection--modal { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; padding: 20px; background: rgba(15, 23, 19, .48); }
  .ps-connection__card { width: 100%; max-width: 560px; max-height: min(90vh, 760px); overflow: auto; border: 1px solid #dce4df; border-radius: 12px; background: #fff; box-shadow: 0 16px 48px rgba(20, 34, 24, .16); }
  .ps-connection--embedded .ps-connection__card { max-width: none; max-height: none; box-shadow: none; }
  .ps-connection__header, .ps-connection__body { padding: 20px 24px; }
  .ps-connection__header { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid #edf0ee; }
  .ps-connection__title { flex: 1; margin: 0; font-size: 17px; font-weight: 650; }
  .ps-connection__badge { padding: 3px 9px; border-radius: 999px; background: #eef1ef; color: #59625c; font-size: 12px; white-space: nowrap; }
  .ps-connection__badge--connected { background: #dbf5e5; color: #087d42; }
  .ps-connection__close { border: 0; background: none; color: #59625c; font-size: 22px; line-height: 1; cursor: pointer; }
  .ps-connection__details { margin: 0; padding: 14px 0; border-block: 1px solid #edf0ee; }
  .ps-connection__row { display: flex; justify-content: space-between; gap: 16px; padding: 7px 0; }
  .ps-connection__row dt { color: #6b746d; }
  .ps-connection__row dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
  .ps-connection__section { padding: 16px 0; border-bottom: 1px solid #edf0ee; }
  .ps-connection__section h3 { margin: 0 0 10px; font-size: 15px; }
  .ps-connection__printers { margin: 0; padding: 0; list-style: none; }
  .ps-connection__printers li { padding: 5px 0; }
  .ps-connection__muted { color: #707a73; }
  .ps-connection__form { display: grid; gap: 10px; }
  .ps-connection__field { display: grid; gap: 4px; }
  .ps-connection__field input { width: 100%; min-height: 36px; padding: 7px 10px; border: 1px solid #cdd8d0; border-radius: 6px; font: inherit; }
  .ps-connection__button { padding: 8px 14px; border: 1px solid #99b5a2; border-radius: 6px; background: #fff; color: #185c36; font: inherit; cursor: pointer; }
  .ps-connection__button:disabled { cursor: default; opacity: .5; }
  .ps-connection__button--primary { border-color: #16834b; background: #16834b; color: #fff; }
  .ps-connection__footer { display: flex; justify-content: flex-end; padding-top: 16px; }
  .ps-connection__error { color: #b42318; overflow-wrap: anywhere; }
  .ps-connection button:focus-visible, .ps-connection input:focus-visible { outline: 2px solid #16834b; outline-offset: 2px; }
`

function createView(
  client: Client,
  options: ConnectionViewOptions,
  close: () => void,
) {
  return defineComponent({
    setup() {
      const root = ref<HTMLDivElement>()
      const snapshot = ref(client.getStatus())
      const printers = ref<PrinterInfo[]>([])
      const code = ref('')
      const account = ref('')
      const error = ref('')
      const pairing = ref(false)
      let active = true
      let revision = 0
      let previousState: typeof snapshot.value.state | undefined

      function report(cause: unknown): void {
        if (!active) {
          return
        }
        error.value = cause instanceof Error ? cause.message : String(cause)
        options.onError?.(cause)
      }

      async function refreshPrinters(): Promise<void> {
        const current = ++revision
        try {
          const result = await client.listPrinters()
          if (active && revision === current) {
            printers.value = result
          }
        } catch (cause) {
          if (revision === current) {
            report(cause)
          }
        }
      }

      async function pair(): Promise<void> {
        pairing.value = true
        error.value = ''
        try {
          await client.pair(code.value, account.value)
          if (active) {
            code.value = ''
          }
        } catch (cause) {
          report(cause)
        } finally {
          if (active) {
            pairing.value = false
          }
        }
      }

      function reconnect(): void {
        error.value = ''
        void client.reconnect().catch(report)
      }

      function row(label: string, value: string) {
        return (
          <div class="ps-connection__row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        )
      }

      function keepFocusInDialog(event: KeyboardEvent): void {
        const container = root.value
        if (!container) {
          return
        }
        const focusable = container.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled)',
        )
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        const activeElement = (container.getRootNode() as ShadowRoot)
          .activeElement
        if (event.shiftKey && activeElement === first && last) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && activeElement === last && first) {
          event.preventDefault()
          first.focus()
        }
      }

      useKeyboardShortcuts(
        [
          { run: close, shortcut: 'Escape' },
          {
            preventDefault: false,
            run: keepFocusInDialog,
            shortcut: ['Tab', 'Shift+Tab'],
          },
        ],
        { enabled: !options.container, isolate: true, target: root },
      )

      const unsubscribe = client.subscribe((next) => {
        snapshot.value = next
        if (next.state === 'connected' && previousState !== 'connected') {
          error.value = ''
          void refreshPrinters()
        } else if (next.state !== 'connected') {
          revision += 1
          printers.value = []
        }
        previousState = next.state
      })
      onMounted(() => {
        void client.connect().catch(() => undefined)
      })
      onBeforeUnmount(() => {
        active = false
        revision += 1
        unsubscribe()
      })

      return () => {
        const state = snapshot.value.state
        let pairingStatus = '—'
        if (state === 'connected') {
          pairingStatus = trans('client.connection.trusted')
        } else if (state === 'pairing-required') {
          pairingStatus = trans('client.connection.untrusted')
        }
        return (
          <div
            class={[
              'ps-connection',
              options.container
                ? 'ps-connection--embedded'
                : 'ps-connection--modal',
            ]}
            ref={root}
          >
            <section
              aria-label={trans('client.connection.clientTitle')}
              aria-modal={options.container ? undefined : 'true'}
              class="ps-connection__card"
              role={options.container ? 'region' : 'dialog'}
            >
              <header class="ps-connection__header">
                <h2 class="ps-connection__title">
                  {trans('client.connection.clientTitle')}
                </h2>
                <span
                  class={[
                    'ps-connection__badge',
                    state === 'connected' && 'ps-connection__badge--connected',
                  ]}
                  role="status"
                >
                  {connectionStateLabel(state)}
                </span>
                <button
                  aria-label={trans('client.connection.close')}
                  class="ps-connection__close"
                  onClick={close}
                  type="button"
                >
                  ×
                </button>
              </header>
              <div class="ps-connection__body">
                <dl class="ps-connection__details">
                  {row(trans('client.connection.address'), snapshot.value.url)}
                  {row(trans('client.connection.method'), 'WebSocket')}
                  {row(trans('client.connection.pairingStatus'), pairingStatus)}
                  {row(
                    trans('client.connection.heartbeat'),
                    snapshot.value.lastHeartbeat
                      ? new Date(snapshot.value.lastHeartbeat).toLocaleString()
                      : '—',
                  )}
                </dl>
                {state === 'pairing-required' && (
                  <form
                    class="ps-connection__section ps-connection__form"
                    onSubmit={(event: Event) => {
                      event.preventDefault()
                      void pair()
                    }}
                  >
                    <h3>{trans('client.connection.pairingRequired')}</h3>
                    <span class="ps-connection__muted">
                      {trans('client.connection.pairingHint')}
                    </span>
                    <label class="ps-connection__field">
                      {trans('client.connection.pairingCode')}
                      <input
                        autocomplete="one-time-code"
                        inputmode="numeric"
                        maxlength={7}
                        onInput={(event: Event) => {
                          code.value = (event.target as HTMLInputElement).value
                        }}
                        value={code.value}
                      />
                    </label>
                    <label class="ps-connection__field">
                      {trans('client.connection.account')}
                      <input
                        maxlength={128}
                        onInput={(event: Event) => {
                          account.value = (
                            event.target as HTMLInputElement
                          ).value
                        }}
                        value={account.value}
                      />
                    </label>
                    <button
                      class="ps-connection__button ps-connection__button--primary"
                      disabled={
                        pairing.value ||
                        !/^\d{6}$/.test(code.value.replace(/\s/g, ''))
                      }
                      type="submit"
                    >
                      {pairing.value
                        ? trans('client.connection.pairing')
                        : trans('client.connection.pair')}
                    </button>
                  </form>
                )}
                <section class="ps-connection__section">
                  <h3>{trans('client.connection.printers')}</h3>
                  {printers.value.length ? (
                    <ul class="ps-connection__printers">
                      {printers.value.map((printer) => (
                        <li key={printer.name}>
                          {printer.displayName || printer.name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span class="ps-connection__muted">
                      {trans('client.connection.noPrinters')}
                    </span>
                  )}
                </section>
                {(error.value || snapshot.value.lastError) && (
                  <p class="ps-connection__error" role="alert">
                    {error.value || snapshot.value.lastError || ''}
                  </p>
                )}
                <footer class="ps-connection__footer">
                  <button
                    class="ps-connection__button"
                    onClick={reconnect}
                    type="button"
                  >
                    {trans('client.connection.reconnect')}
                  </button>
                </footer>
              </div>
            </section>
          </div>
        )
      }
    },
  })
}

/** 在隔离样式的宿主中挂载连接界面。 */
export function mountConnectionView(
  client: Client,
  options: ConnectionViewOptions,
  onClose: () => void,
): ConnectionViewHandle {
  const container = options.container ?? document.body
  const owner = container.ownerDocument
  const previousFocus = owner.activeElement as HTMLElement | null
  const host = owner.createElement('div')
  host.dataset.printStudioConnection = ''
  const shadow = host.attachShadow({ mode: 'open' })
  const style = owner.createElement('style')
  style.textContent = styles
  const root = owner.createElement('div')
  shadow.append(style, root)
  let closed = false
  const View = createView(client, options, close)
  const Boundary = defineComponent({
    errorCaptured(error) {
      if (options.onError) {
        options.onError(error)
      } else {
        console.error(error)
      }
      return false
    },
    render: () => <View />,
  })

  function close(): void {
    if (closed) {
      return
    }
    closed = true
    const restoreFocus = owner.activeElement === host
    render(null, root)
    host.remove()
    onClose()
    if (restoreFocus) {
      previousFocus?.focus()
    }
  }

  try {
    container.append(host)
    render(<Boundary />, root)
    if (!options.container) {
      shadow.querySelector<HTMLElement>('button')?.focus()
    }
  } catch (error) {
    host.remove()
    throw error
  }
  return { close, element: host }
}

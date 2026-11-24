import { h } from 'vue'

import type { useDesktopWorkspace } from './use-desktop-workspace'

import { trans } from './locales/runtime'

type JobView = 'history' | 'jobs' | 'queue'

/** 将工作区状态及操作映射到侧栏视图。 */
export function createDesktopPanels(
  workspace: ReturnType<typeof useDesktopWorkspace>,
) {
  const {
    allowedOrigins,
    config,
    configure,
    copies,
    createPairing,
    info,
    jobs,
    logs,
    print,
    printers,
    refreshPrinters,
    removeJob,
    revokeTrust,
    run,
    section,
    selectedPrinter,
  } = workspace

  function textField(
    label: string,
    value: string,
    change: (value: string) => void,
    placeholder = '',
  ) {
    return h('label', { class: 'client__field' }, [
      label,
      h('input', {
        onInput: (event: Event) =>
          change((event.target as HTMLInputElement).value),
        placeholder,
        value,
      }),
    ])
  }

  function renderConnection() {
    const current = info.value
    return [
      h('div', { class: 'client__section-title' }, [
        h('h2', trans('client.connection.title')),
        h(
          'span',
          { class: 'client__badge' },
          current?.connections
            ? trans('client.connection.connected')
            : trans('client.connection.waiting'),
        ),
      ]),
      h('div', { class: 'client__row' }, [
        h('span', trans('client.connection.address')),
        h('strong', current?.url ?? '—'),
      ]),
      h('div', { class: 'client__row' }, [
        h('span', trans('client.connection.count')),
        h('strong', String(current?.connections ?? 0)),
      ]),
      h('div', { class: 'client__row' }, [
        h('span', trans('client.connection.lastHeartbeat')),
        h(
          'strong',
          current?.lastHeartbeat
            ? new Date(current.lastHeartbeat).toLocaleString()
            : '—',
        ),
      ]),
      h(
        'button',
        { onClick: () => void run(createPairing) },
        trans('client.connection.generatePairing'),
      ),
      current?.pairing
        ? h('div', { class: 'client__pairing' }, [
            h('small', trans('client.connection.pairingInstructions')),
            h(
              'strong',
              current.pairing.code.replace(/(\d{3})(\d{3})/, '$1 $2'),
            ),
            h(
              'small',
              trans('client.connection.pairingExpiry', {
                time: new Date(current.pairing.expiresAt).toLocaleTimeString(),
              }),
            ),
          ])
        : null,
      h('h3', trans('client.connection.trustedPlatforms')),
      ...(current?.trusts.length
        ? current.trusts.map((trust) =>
            h('article', { class: 'client__item' }, [
              h('strong', trust.origin),
              h(
                'small',
                trust.account || trans('client.connection.missingAccount'),
              ),
              h(
                'button',
                {
                  onClick: () => void run(() => revokeTrust(trust.id)),
                },
                trans('client.connection.revoke'),
              ),
            ]),
          )
        : [
            h(
              'p',
              { class: 'client__muted' },
              trans('client.connection.empty'),
            ),
          ]),
      h(
        'button',
        {
          onClick: () => {
            section.value = 'configuration'
          },
        },
        trans('client.configuration.title'),
      ),
    ]
  }

  function renderConfig() {
    const current = config.value
    if (!current) {
      return [h('p', trans('client.configuration.loading'))]
    }
    return [
      h('h2', trans('client.configuration.title')),
      textField(
        trans('client.configuration.listenAddress'),
        current.host,
        (value) => {
          current.host = value
        },
      ),
      textField(
        trans('client.configuration.port'),
        String(current.port),
        (value) => {
          current.port = Number(value)
        },
      ),
      textField(
        trans('client.configuration.certificate'),
        current.certificatePath,
        (value) => {
          current.certificatePath = value
        },
        trans('client.configuration.certificatePlaceholder'),
      ),
      textField(
        trans('client.configuration.key'),
        current.keyPath,
        (value) => {
          current.keyPath = value
        },
        trans('client.configuration.keyPlaceholder'),
      ),
      h('label', { class: 'client__field' }, [
        trans('client.configuration.allowedOrigins'),
        h('textarea', {
          onInput: (event: Event) => {
            allowedOrigins.value = (event.target as HTMLTextAreaElement).value
          },
          placeholder: 'https://print.example.com',
          rows: 4,
          value: allowedOrigins.value,
        }),
      ]),
      h(
        'p',
        { class: 'client__muted' },
        trans('client.configuration.restartNotice'),
      ),
      h(
        'button',
        { onClick: () => void run(configure) },
        trans('client.configuration.save'),
      ),
    ]
  }

  function renderPrinters() {
    return [
      h('h2', trans('client.printers.title')),
      h('label', { class: 'client__field' }, [
        trans('client.printers.printer'),
        h(
          'select',
          {
            onChange: (event: Event) => {
              selectedPrinter.value = (event.target as HTMLSelectElement).value
            },
            value: selectedPrinter.value,
          },
          [
            h('option', { value: '' }, trans('client.printers.select')),
            ...printers.value.map((printer) =>
              h(
                'option',
                { value: printer.name },
                printer.displayName || printer.name,
              ),
            ),
          ],
        ),
      ]),
      h('label', { class: 'client__field' }, [
        trans('client.printers.copies'),
        h('input', {
          max: 100,
          min: 1,
          onInput: (event: Event) => {
            copies.value = Number((event.target as HTMLInputElement).value)
          },
          type: 'number',
          value: copies.value,
        }),
      ]),
      h(
        'button',
        { onClick: () => void run(() => print()) },
        trans('client.printers.printDocument'),
      ),
      h(
        'button',
        { onClick: () => void run(() => print(true)) },
        trans('client.printers.printTestPage'),
      ),
      h(
        'button',
        { onClick: () => void run(refreshPrinters) },
        trans('client.printers.refresh'),
      ),
    ]
  }

  function renderJobs(mode: JobView) {
    const visible = jobs.value.filter((job) => {
      const terminal = ['failed', 'submitted', 'unknown'].includes(job.status)
      if (mode === 'queue') {
        return !terminal
      }
      return mode !== 'history' || terminal
    })
    return [
      h('h2', trans(`client.jobs.${mode}`)),
      ...visible.map((job) =>
        h('article', { class: 'client__item' }, [
          h('strong', trans(`client.jobs.status.${job.status}`)),
          h('span', job.printerName),
          h('small', job.source),
          h('small', job.id),
          job.error ? h('p', job.error) : null,
          ['failed', 'submitted', 'unknown'].includes(job.status)
            ? h(
                'button',
                {
                  onClick: () => void run(() => removeJob(job.id)),
                },
                trans('client.jobs.remove'),
              )
            : null,
        ]),
      ),
      visible.length
        ? null
        : h('p', { class: 'client__muted' }, trans('client.jobs.empty')),
    ]
  }

  function renderLogs() {
    return [
      h('h2', trans('client.logs.title')),
      ...logs.value.map((entry) => h('p', { class: 'client__item' }, entry)),
    ]
  }

  return {
    configuration: renderConfig,
    connection: renderConnection,
    history: () => renderJobs('history'),
    jobs: () => renderJobs('jobs'),
    logs: renderLogs,
    printers: renderPrinters,
    queue: () => renderJobs('queue'),
  }
}

<script setup lang="ts">
import { useIntervalFn, useMediaQuery } from '@vueuse/core'
import { computed, h, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import type { useDesktopWorkspace } from '@/renderer/composables/use-desktop-workspace'

import {
  ButtonGroup,
  ClientBadge,
  ClientCard,
  ClientEmptyValue,
  ClientHeading,
  ClientHint,
} from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import { useCopyServiceAddress } from '@/renderer/composables/use-copy-service-address'
import { trans } from '@/renderer/locales/runtime'

/** 引导网页配对，并管理已保存的网页授权。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'createPairing'
    | 'info'
    | 'pairingApproval'
    | 'reconnectService'
    | 'revokeTrust'
    | 'run'
    | 'serviceStatus'
    | 'viewLogs'
  >
}>()
const {
  createPairing,
  info,
  pairingApproval,
  reconnectService,
  revokeTrust,
  run,
  serviceStatus,
  viewLogs,
} = props.workspace

const generating = ref(false)
const { copied, copyAddress } = useCopyServiceAddress(() => info.value?.url)
const narrow = useMediaQuery('(max-width: 900px)')
const pairingExpiresAt = computed(() => info.value?.pairing?.expiresAt ?? 0)
const remainingSeconds = ref(0)
const codeRequired = computed(() => info.value?.config.pairingMode === 'code')
const pairing = computed(() =>
  remainingSeconds.value > 0 ? info.value?.pairing : undefined,
)

/** 以实际到期时间为准，生成新码时立即刷新，避免窗口休眠后继续显示旧值。 */
function updatePairingCountdown(): void {
  remainingSeconds.value = Math.max(
    0,
    Math.ceil((pairingExpiresAt.value - Date.now()) / 1000),
  )
}

watch(pairingExpiresAt, updatePairingCountdown, { immediate: true })
useIntervalFn(updatePairingCountdown, 1000)

const codeAction = computed(() =>
  pairing.value
    ? trans('client.connection.regeneratePairing')
    : trans('client.connection.generatePairing'),
)
const currentStep = computed(() => {
  if (pairingApproval.value) {
    return 'approve'
  }
  if (pairing.value) {
    return 'code'
  }
  return 'open'
})

/** 生成或替换主进程中的配对码，直到工作区刷新完成才恢复按钮。 */
async function generateCode(): Promise<void> {
  if (generating.value || serviceStatus.value !== 'running') {
    return
  }
  generating.value = true
  try {
    await run(createPairing)
  } finally {
    generating.value = false
  }
}
</script>

<template>
  <div class="@container">
    <div
      class="grid gap-4 @min-[36rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
    >
      <client-card
        aria-labelledby="pairing-address-title"
        class="flex flex-col"
        variant="panel"
      >
        <div class="grid gap-2.5 px-5 py-4">
          <div class="flex items-center gap-2">
            <client-icon
              class="size-4 shrink-0 text-accent"
              name="connection"
            />
            <client-heading
              :title="trans('client.connection.address')"
              title-id="pairing-address-title"
            />
          </div>
          <div
            class="flex min-w-0 items-center gap-2 rounded-client-control border border-edge bg-panel-2 p-1 pl-3"
          >
            <code
              v-if="info"
              class="min-w-0 flex-1 font-client-mono [overflow-wrap:anywhere]"
              data-selectable-text
            >
              {{ info.url }}
            </code>
            <client-empty-value v-else class="flex-1" inline />
            <t-button
              :aria-label="trans('client.connection.copyAddress')"
              :disabled="!info?.url"
              class="shrink-0"
              size="small"
              theme="default"
              variant="text"
              @click="copyAddress"
            >
              <template #icon>
                <client-icon :name="copied ? 'check' : 'copy'" class="size-4" />
              </template>
              {{
                trans(
                  copied
                    ? 'client.connection.copied'
                    : 'client.workspace.editCopy',
                )
              }}
            </t-button>
            <span aria-live="polite" class="sr-only">
              {{ copied ? trans('client.connection.copied') : '' }}
            </span>
          </div>
        </div>
        <div
          class="mt-auto flex min-h-12 items-center border-t border-edge px-5 py-2.5"
        >
          <router-link
            v-slot="{ href, navigate }"
            custom
            :to="{ name: 'configuration', query: { tab: 'connection' } }"
          >
            <button-group
              :actions="[
                {
                  href,
                  id: 'pairing-connection-settings',
                  onClick: navigate,
                  slots: {
                    icon: () => [
                      h(ClientIcon, { class: 'size-4', name: 'settings' }),
                    ],
                  },
                  tag: 'a',
                  text: trans('client.configuration.connectionTitle'),
                  theme: 'default',
                  variant: 'outline',
                },
                {
                  disabled: serviceStatus === 'loading',
                  id: 'pairing-reconnect',
                  loading: serviceStatus === 'loading',
                  onClick: () => run(reconnectService),
                  slots: {
                    icon: () => [
                      h(ClientIcon, { class: 'size-4', name: 'refresh' }),
                    ],
                  },
                  text: trans('client.menu.reconnect'),
                  theme: 'default',
                  variant: 'outline',
                },
              ]"
              size="medium"
            />
          </router-link>
        </div>
      </client-card>

      <client-card
        aria-labelledby="pairing-connections-title"
        class="grid content-center gap-3 px-5 py-4"
        variant="panel"
      >
        <client-heading
          :title="trans('client.connection.count')"
          title-id="pairing-connections-title"
        />
        <div class="flex min-h-11 items-baseline gap-1.5">
          <template v-if="info">
            <strong class="text-4xl leading-tight font-semibold tabular-nums">
              {{ info.connections.toLocaleString() }}
            </strong>
            <span class="text-ink-muted">
              {{ trans('client.connection.countUnit') }}
            </span>
          </template>
          <client-empty-value v-else class="self-center" />
        </div>
        <client-hint class="m-0">
          {{ trans('client.connection.separateStates') }}
        </client-hint>
      </client-card>
    </div>
  </div>

  <client-card aria-labelledby="pairing-guide-title" variant="panel">
    <div class="flex items-start gap-3 px-5 pt-5">
      <span
        class="flex size-9 shrink-0 items-center justify-center rounded-client-control bg-accent-soft text-accent"
      >
        <client-icon class="size-5" name="connection" />
      </span>
      <client-heading
        :description="trans('client.connection.intro')"
        :title="trans('client.connection.connectWebsite')"
        title-id="pairing-guide-title"
      />
    </div>

    <template v-if="serviceStatus === 'running' && info">
      <div class="px-5 py-5">
        <t-steps
          :current="currentStep"
          :layout="narrow ? 'vertical' : 'horizontal'"
          readonly
        >
          <t-step-item
            value="open"
            :content="trans('client.connection.openWebsiteHint')"
            :title="trans('client.connection.openWebsite')"
          />
          <t-step-item
            value="code"
            :content="
              trans(
                codeRequired
                  ? 'client.connection.pairingInstructions'
                  : 'client.connection.optionalCodeHint',
              )
            "
            :title="trans('client.connection.enterCode')"
          />
          <t-step-item
            value="approve"
            :content="trans('client.connection.approveWebsiteHint')"
            :title="trans('client.connection.approveWebsite')"
          />
        </t-steps>
      </div>

      <div
        class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-b-client-panel border-t border-edge bg-panel-2 px-5 py-3.5"
      >
        <div class="min-w-0 flex-1 basis-[18rem]" role="status">
          <template v-if="pairingApproval">
            <p class="m-0 font-semibold">
              {{ trans('client.connection.pending') }}
            </p>
            <client-hint class="mt-1 mb-0 [overflow-wrap:anywhere]">
              {{ pairingApproval.origin }}
            </client-hint>
          </template>
          <template v-else-if="pairing">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span class="font-semibold">
                {{ trans('client.configuration.pairingModeCode') }}
              </span>
              <client-badge tone="previewing">
                {{ trans('client.connection.awaitingCode') }}
              </client-badge>
            </div>
            <strong
              class="my-1.5 block text-4xl leading-tight font-semibold tracking-wider text-brand-ink tabular-nums [font-family:Arial,sans-serif]"
              data-selectable-text
            >
              {{ pairing.code.replace(/(\d{3})(\d{3})/, '$1 $2') }}
            </strong>
            <client-hint aria-live="off" class="m-0 tabular-nums" role="timer">
              {{
                trans('client.connection.pairingCountdown', {
                  seconds: String(remainingSeconds),
                })
              }}
            </client-hint>
          </template>
          <template v-else>
            <p class="m-0 font-semibold">
              {{
                trans(
                  codeRequired
                    ? 'client.connection.codeReady'
                    : 'client.connection.awaitingRequest',
                )
              }}
            </p>
            <client-hint class="mt-1 mb-0">
              {{
                trans(
                  codeRequired
                    ? 'client.connection.codeReadyHint'
                    : 'client.connection.awaitingRequestHint',
                )
              }}
            </client-hint>
          </template>
        </div>
        <t-button
          :disabled="Boolean(pairingApproval)"
          :loading="generating"
          :theme="codeRequired && !pairing ? 'primary' : 'default'"
          :variant="codeRequired && !pairing ? 'base' : 'outline'"
          @click="generateCode"
        >
          {{ codeAction }}
        </t-button>
      </div>
    </template>
    <div v-else-if="serviceStatus === 'loading'" class="p-5" role="status">
      <t-loading size="small" :text="trans('client.workspace.statusLoading')" />
    </div>
    <div v-else class="p-5">
      <t-alert
        theme="error"
        :message="trans('client.connection.serviceError')"
      />
    </div>
  </client-card>

  <client-card
    aria-labelledby="paired-websites-title"
    class="p-5"
    variant="panel"
  >
    <client-heading
      :title="trans('client.connection.trustedPlatforms')"
      title-id="paired-websites-title"
    >
      <client-badge v-if="info">
        {{
          trans('client.connection.trustCount', {
            count: String(info.trusts.length),
          })
        }}
      </client-badge>
    </client-heading>
    <ul v-if="info?.trusts.length" class="m-0 mt-3 list-none p-0">
      <li
        v-for="trust in info.trusts"
        :key="trust.id"
        :data-search-value="trust.id"
        class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-edge py-3 last:pb-0 focus:outline focus:outline-1 focus:outline-focus-border focus:-outline-offset-1"
        data-search-kind="trust"
        tabindex="-1"
      >
        <div class="flex min-w-0 flex-1 basis-[18rem] items-center gap-3">
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-client-control bg-panel-2 text-ink-muted"
          >
            <client-icon class="size-4" name="connection" />
          </span>
          <div class="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
            <strong class="font-semibold" data-selectable-text>
              {{ trust.origin }}
            </strong>
            <div
              class="flex flex-wrap gap-x-3 gap-y-0.5 text-client-body-sm text-ink-muted"
            >
              <span>
                {{ trust.account || trans('client.connection.missingAccount') }}
              </span>
              <span>
                {{ trans('client.connection.pairedAt') }}
                {{ new Date(trust.createdAt).toLocaleString() }}
              </span>
            </div>
          </div>
        </div>
        <button-group
          :actions="[
            {
              id: `trust-${trust.id}-logs`,
              onClick: () => run(() => viewLogs({ search: trust.origin })),
              text: trans('client.logs.title'),
              theme: 'default',
              variant: 'outline',
            },
            {
              id: `trust-${trust.id}-revoke`,
              onClick: () => run(() => revokeTrust(trust.id)),
              text: trans('client.connection.revoke'),
              theme: 'danger',
              variant: 'outline',
            },
          ]"
          size="medium"
        />
      </li>
    </ul>
    <div
      v-else-if="info"
      class="mt-3 flex items-center gap-3 rounded-client-control border border-dashed border-edge bg-panel-2 px-4 py-3"
    >
      <client-icon class="size-5 shrink-0 text-ink-muted" name="connection" />
      <div>
        <p class="m-0 font-semibold">{{ trans('client.connection.empty') }}</p>
        <client-hint class="mt-1 mb-0">
          {{ trans('client.connection.emptyHint') }}
        </client-hint>
      </div>
    </div>
    <client-hint v-else class="mt-2 mb-0">
      {{
        trans(
          serviceStatus === 'loading'
            ? 'client.workspace.statusLoading'
            : 'client.connection.trustsUnavailable',
        )
      }}
    </client-hint>
  </client-card>
</template>

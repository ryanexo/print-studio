<script setup lang="ts">
import { trans } from '@/locales'

/** 打印与升级共用的显式授权操作。 */
defineProps<{ disabled: boolean; hint: string; readyToAuthorize: boolean }>()
const pairingCode = defineModel<string>({ required: true })
const emit = defineEmits<{ authorize: [] }>()
</script>

<template>
  <div class="grid gap-2">
    <p aria-live="polite" class="m-0 text-xs text-t-secondary">{{ hint }}</p>
    <div class="flex flex-wrap items-end gap-2">
      <label class="grid min-w-0 flex-1 gap-1 text-xs text-t-secondary">
        {{ trans('desktop-connection.pairingCode') }}
        <t-input
          v-model="pairingCode"
          maxlength="6"
          :placeholder="trans('desktop-connection.pairingPlaceholder')"
          :disabled="disabled"
        />
      </label>
      <t-button :disabled="!readyToAuthorize" @click="emit('authorize')">
        {{ trans('desktop-connection.authorize') }}
      </t-button>
    </div>
  </div>
</template>

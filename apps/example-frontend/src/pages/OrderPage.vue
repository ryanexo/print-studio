<script setup lang="ts">
import { trans } from '@printstack/print-studio'

import { useWorkspaceContext } from '../composables/workspace-context'

const {
  allOrdersSelected,
  formatNumber,
  loadOrders,
  openPrintDialog,
  orderKeyword,
  orders,
  printAll,
  resetOrders,
  selectedOrderIds,
  statusFilter,
  toggleAllOrders,
  toggleOrder,
} = useWorkspaceContext()
</script>

<template>
  <section class="example-page example-orders">
    <div class="example-page__toolbar flex justify-between items-center">
      <div class="example-page__copy">
        <h2>{{ trans('example.orders.orderPageTitle') }}</h2>
        <p>{{ trans('example.orders.orderPageDescription') }}</p>
      </div>
      <div class="example-page__actions flex items-center">
        <button
          class="example-button example-button--secondary"
          :disabled="selectedOrderIds.length === 0"
          @click="openPrintDialog"
        >
          {{
            trans('example.orders.printSelected', {
              count: selectedOrderIds.length,
            })
          }}
        </button>
        <button
          class="example-button example-button--primary"
          @click="printAll"
        >
          {{ trans('example.orders.printAll') }}
        </button>
      </div>
    </div>
    <div class="example-orders__filters flex items-center">
      <label class="example-search flex items-center example-search--wide">
        <span>⌕</span>
        <input
          v-model="orderKeyword"
          :placeholder="trans('example.orders.search')"
          @keyup.enter="loadOrders"
        />
      </label>
      <select v-model="statusFilter" @change="loadOrders">
        <option value="">{{ trans('example.orders.allStatuses') }}</option>
        <option value="已报工">{{ trans('example.orders.reported') }}</option>
        <option value="已完成">{{ trans('example.orders.finished') }}</option>
        <option value="生产中">{{ trans('example.orders.inProgress') }}</option>
        <option value="待复核">{{ trans('example.orders.review') }}</option>
      </select>
      <button
        class="example-button example-button--outline"
        @click="loadOrders"
      >
        {{ trans('example.orders.query') }}
      </button>
      <button class="example-button example-button--text" @click="resetOrders">
        {{ trans('example.orders.reset') }}
      </button>
    </div>
    <div class="example-panel example-panel--table">
      <div class="example-panel__heading flex justify-between items-center">
        <div>
          <h3>{{ trans('example.orders.list') }}</h3>
          <span>
            {{
              trans('example.orders.count', {
                total: orders.length,
                selected: selectedOrderIds.length,
              })
            }}
          </span>
        </div>
        <span class="example-panel__label">
          {{ trans('example.orders.orderDataLabel') }}
        </span>
      </div>
      <div class="example-orders__table w-full overflow-auto">
        <table>
          <thead>
            <tr>
              <th class="example-orders__checkbox text-center">
                <input
                  type="checkbox"
                  :aria-label="trans('example.orders.selectAll')"
                  :checked="allOrdersSelected"
                  @change="toggleAllOrders"
                />
              </th>
              <th class="example-orders__index">
                {{ trans('example.orders.index') }}
              </th>
              <th>{{ trans('example.orders.number') }}</th>
              <th>{{ trans('example.orders.product') }}</th>
              <th>{{ trans('example.orders.location') }}</th>
              <th>{{ trans('example.orders.operator') }}</th>
              <th>{{ trans('example.orders.planned') }}</th>
              <th>{{ trans('example.orders.completed') }}</th>
              <th>{{ trans('example.orders.defect') }}</th>
              <th>{{ trans('example.orders.status') }}</th>
              <th>{{ trans('example.orders.time') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(order, index) in orders" :key="order.id">
              <td class="example-orders__checkbox text-center">
                <input
                  type="checkbox"
                  :aria-label="
                    trans('example.orders.selectOne', { number: order.orderNo })
                  "
                  :checked="selectedOrderIds.includes(order.id)"
                  @change="toggleOrder(order.id)"
                />
              </td>
              <td class="example-orders__index">{{ index + 1 }}</td>
              <td>
                <strong class="example-orders__number">
                  {{ order.orderNo }}
                </strong>
              </td>
              <td>{{ order.productName }}</td>
              <td>
                <span>{{ order.workshop }}</span>
                <small class="example-orders__detail">
                  {{ order.productionLine }}
                </small>
              </td>
              <td>{{ order.operator }}</td>
              <td>{{ formatNumber(order.plannedQty) }}</td>
              <td class="example-orders__completed">
                {{ formatNumber(order.completedQty) }}
              </td>
              <td class="example-orders__defect">
                {{ formatNumber(order.defectQty) }}
              </td>
              <td>
                <span
                  class="example-orders__status"
                  :data-status="order.status"
                >
                  {{ order.status }}
                </span>
              </td>
              <td class="example-orders__detail">{{ order.reportDate }}</td>
            </tr>
            <tr v-if="orders.length === 0">
              <td colspan="11" class="example-orders__empty">
                {{ trans('example.orders.empty') }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

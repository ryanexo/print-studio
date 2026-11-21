<script setup lang="ts">
import { useWorkspaceContext } from '../composables/workspace-context'
import { trans } from '../locales'

const {
  components,
  createTemplate,
  filteredTemplates,
  openTemplateEditor,
  removeTemplate,
  templateKeyword,
  templates,
} = useWorkspaceContext()
</script>

<template>
  <section class="example-page">
    <div class="example-page__toolbar flex justify-between items-center">
      <div class="example-page__copy">
        <h2>{{ trans('templates.templatePageTitle') }}</h2>
        <p>{{ trans('templates.templatePageDescription') }}</p>
      </div>
      <div class="example-page__actions flex items-center">
        <label class="example-search flex items-center">
          <span>⌕</span>
          <input
            v-model="templateKeyword"
            :placeholder="trans('templates.search')"
          />
        </label>
        <button
          class="example-button example-button--primary"
          @click="createTemplate"
        >
          {{ trans('templates.add') }}
        </button>
      </div>
    </div>

    <div class="example-stats grid">
      <div class="example-stats__card relative">
        <span>{{ trans('templates.total') }}</span>
        <strong>{{ templates.length }}</strong>
        <small>{{ trans('templates.maintained') }}</small>
      </div>
      <div class="example-stats__card relative example-stats__card--blue">
        <span>{{ trans('templates.availableComponents') }}</span>
        <strong>{{ components.length }}</strong>
        <small>{{ trans('templates.fromApi') }}</small>
      </div>
      <div class="example-stats__card relative example-stats__card--green">
        <span>{{ trans('templates.workflow') }}</span>
        <strong>{{ trans('templates.stepCount') }}</strong>
        <small>{{ trans('templates.steps') }}</small>
      </div>
    </div>

    <div class="example-panel example-panel--table">
      <div class="example-panel__heading flex justify-between items-center">
        <div>
          <h3>{{ trans('templates.list') }}</h3>
          <span>
            {{
              trans('templates.count', {
                count: filteredTemplates.length,
              })
            }}
          </span>
        </div>
        <span class="example-panel__label">
          {{ trans('templates.remote') }}
        </span>
      </div>
      <div class="example-template-grid grid">
        <article
          v-for="template in filteredTemplates"
          :key="template.id"
          class="example-template-card"
        >
          <div
            class="example-template-card__preview relative grid place-items-center"
          >
            <div class="example-paper relative">
              <div class="example-paper__title">{{ template.name }}</div>
              <div class="example-paper__line"></div>
              <div class="example-paper__grid grid">
                <span></span>
                <span></span>
                <span></span>
              </div>
              <div class="example-paper__qr absolute grid place-items-center">
                QR
              </div>
              <div class="example-paper__footer"></div>
            </div>
            <span class="example-template-card__badge absolute">
              {{ trans('templates.category') }}
            </span>
          </div>
          <div class="example-template-card__body">
            <div
              class="example-template-card__title flex items-center justify-between"
            >
              <h3>{{ template.name }}</h3>
            </div>
            <p>{{ template.description }}</p>
            <div class="example-template-card__meta flex justify-between">
              <span>
                {{
                  trans('templates.updated', {
                    time: template.updatedAt,
                  })
                }}
              </span>
            </div>
            <div
              class="example-template-card__actions flex justify-between items-center"
            >
              <button
                class="example-button example-button--outline"
                @click="openTemplateEditor(template.id)"
              >
                {{ trans('templates.edit') }}
              </button>
              <button
                class="example-button example-button--text example-button--danger"
                @click="removeTemplate(template)"
              >
                {{ trans('templates.delete') }}
              </button>
            </div>
          </div>
        </article>
        <div
          v-if="filteredTemplates.length === 0"
          class="example-template-grid__empty text-center"
        >
          {{ trans('templates.empty') }}
        </div>
      </div>
    </div>

    <div class="example-panel example-panel--components">
      <div class="example-panel__heading flex justify-between items-center">
        <div>
          <h3>{{ trans('templates.components') }}</h3>
          <span>{{ trans('templates.componentsSource') }}</span>
        </div>
        <span class="example-panel__tip">
          {{ trans('templates.componentsTip') }}
        </span>
      </div>
      <div class="example-catalog flex">
        <div
          v-for="component in components"
          :key="component.type"
          class="example-catalog__item flex items-center"
        >
          <div class="example-catalog__icon grid place-items-center">
            {{ component.icon }}
          </div>
          <div>
            <strong>{{ component.label }}</strong>
            <span>{{ component.description }}</span>
          </div>
          <em>{{ component.category }}</em>
        </div>
      </div>
    </div>
  </section>
</template>

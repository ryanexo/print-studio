<script setup lang="ts">
import { withBase } from 'vitepress'

const converters = [
  {
    description:
      '将 hiprint JSON 模板转换为 Print Studio 文档，继续编辑与打印。',
    format: 'JSON → JSON',
    href: '/integration/hiprint-converter',
    icon: 'H',
    name: 'hiprint',
    number: '01',
  },
]
</script>

<template>
  <div class="ps-converter-directory">
    <header class="ps-converter-directory__header">
      <span class="ps-converter-directory__eyebrow">TEMPLATE CONVERTERS</span>
      <h2>模板转换器</h2>
      <p>选择原有模板的格式，转换为 Print Studio 文档，延续已有的打印工作。</p>
    </header>

    <div class="ps-converter-directory__heading">
      <div>
        <span class="ps-converter-directory__section-label">选择来源</span>
        <h2>从哪里迁移？</h2>
      </div>
      <span class="ps-converter-directory__count">
        {{ converters.length }} 个转换器可用
      </span>
    </div>

    <div class="ps-converter-directory__grid">
      <a
        v-for="converter in converters"
        :key="converter.href"
        class="ps-converter-directory__card"
        :href="withBase(converter.href)"
      >
        <div class="ps-converter-directory__card-top">
          <span class="ps-converter-directory__icon" aria-hidden="true">
            {{ converter.icon }}
          </span>
          <span class="ps-converter-directory__number">
            {{ converter.number }}
          </span>
        </div>
        <div class="ps-converter-directory__card-body">
          <span class="ps-converter-directory__format">
            {{ converter.format }}
          </span>
          <h3>{{ converter.name }}</h3>
          <p>{{ converter.description }}</p>
        </div>
        <span class="ps-converter-directory__link">
          打开转换器
          <span aria-hidden="true">↗</span>
        </span>
      </a>

      <div
        class="ps-converter-directory__card ps-converter-directory__card--future"
        aria-disabled="true"
      >
        <div class="ps-converter-directory__card-top">
          <span
            class="ps-converter-directory__icon ps-converter-directory__icon--future"
            aria-hidden="true"
          >
            ···
          </span>
          <span class="ps-converter-directory__number">NEXT</span>
        </div>
        <div class="ps-converter-directory__card-body">
          <span class="ps-converter-directory__format">COMING SOON</span>
          <h3>更多转换器</h3>
          <p>暂未提供其他模板格式。</p>
        </div>
        <span class="ps-converter-directory__future-label">敬请期待</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ps-converter-directory {
  padding: 24px 0 56px;
}
.ps-converter-directory__header {
  position: relative;
  overflow: hidden;
  padding: 48px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 24px;
  background:
    radial-gradient(
      circle at 88% 12%,
      rgba(69, 135, 235, 0.24),
      transparent 38%
    ),
    var(--vp-c-bg-soft);
}
.ps-converter-directory__eyebrow,
.ps-converter-directory__section-label,
.ps-converter-directory__format,
.ps-converter-directory__number {
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
}
.ps-converter-directory__header h2 {
  margin: 14px 0 12px;
  padding: 0;
  border: 0;
  font-size: clamp(26px, 4vw, 36px);
  letter-spacing: -0.04em;
}
.ps-converter-directory__header p {
  max-width: 560px;
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 16px;
  line-height: 1.8;
}
.ps-converter-directory__heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 20px;
  margin: 48px 0 20px;
}
.ps-converter-directory__heading h2 {
  margin: 6px 0 0;
  padding: 0;
  border: 0;
  font-size: 24px;
}
.ps-converter-directory__count,
.ps-converter-directory__future-label {
  color: var(--vp-c-text-3);
  font-size: 13px;
}
.ps-converter-directory__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 18px;
}
.ps-converter-directory__card {
  display: flex;
  min-height: 260px;
  flex-direction: column;
  padding: 26px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 18px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}
a.ps-converter-directory__card:hover,
a.ps-converter-directory__card:focus-visible {
  transform: translateY(-4px);
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 14px 34px rgba(39, 93, 171, 0.14);
}
a.ps-converter-directory__card:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 3px;
}
.ps-converter-directory__card--future {
  border-style: dashed;
  background: transparent;
}
.ps-converter-directory__card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.ps-converter-directory__icon {
  display: grid;
  width: 46px;
  height: 46px;
  place-items: center;
  border-radius: 14px;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 20px;
  font-weight: 800;
}
.ps-converter-directory__icon--future {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-3);
}
.ps-converter-directory__card-body {
  flex: 1;
  margin-top: 28px;
}
.ps-converter-directory__card-body h3 {
  margin: 5px 0 8px;
  font-size: 22px;
}
.ps-converter-directory__card-body p {
  margin: 0 0 22px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.7;
}
.ps-converter-directory__link {
  display: flex;
  justify-content: space-between;
  color: var(--vp-c-brand-1);
  font-size: 14px;
  font-weight: 600;
}
@media (max-width: 600px) {
  .ps-converter-directory__header {
    padding: 30px 24px;
  }
  .ps-converter-directory__heading {
    align-items: start;
    flex-direction: column;
    gap: 8px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ps-converter-directory__card {
    transition: none;
  }
}
</style>

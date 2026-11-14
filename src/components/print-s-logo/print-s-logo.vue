<script setup lang="ts">
import { useIntervalFn, usePreferredReducedMotion } from '@vueuse/core'
import { ref, watch } from 'vue'

import { trans } from '@/locales/runtime'

interface Props {
  holdMs?: number
  transitionMs?: number
  variant?: 'dark' | 'light'
}

const props = withDefaults(defineProps<Props>(), {
  holdMs: 2600,
  transitionMs: 480,
  variant: 'dark',
})

const suffixes = ['TUDIO', 'CAPE', 'TYLE'] as const
const activeSuffixIndex = ref(0)
const prefersReducedMotion = usePreferredReducedMotion()

const { pause: pauseSuffixRotation, resume: resumeSuffixRotation } =
  useIntervalFn(
    () => {
      activeSuffixIndex.value = (activeSuffixIndex.value + 1) % suffixes.length
    },
    props.holdMs,
    { immediate: false },
  )

watch(
  prefersReducedMotion,
  (reducedMotion) => {
    if (reducedMotion === 'reduce') {
      pauseSuffixRotation()
      return
    }

    resumeSuffixRotation()
  },
  { immediate: true },
)
</script>

<template>
  <svg
    class="print-s-logo"
    :class="`print-s-logo--${props.variant}`"
    viewBox="0 0 332 48"
    role="img"
    :aria-label="trans('app.app.logoAccessibleLabel')"
    preserveAspectRatio="xMinYMid meet"
  >
    <g class="print-s-logo__mark" aria-hidden="true">
      <rect
        class="print-s-logo__mark-fill"
        x="2"
        y="2"
        width="44"
        height="44"
        rx="4"
      />
      <path
        class="print-s-logo__mark-cut"
        d="M14 13H34C39 13 42 16 42 21V27C42 32 39 35 34 35H17"
      />
      <path class="print-s-logo__mark-cut" d="M17 24H33" />
      <path class="print-s-logo__mark-notch" d="M7 7V17M7 7H17" />
      <circle class="print-s-logo__mark-dot" cx="37" cy="10" r="2.5" />
    </g>
    <g class="print-s-logo__wordmark" aria-hidden="true">
      <text class="print-s-logo__word" x="64" y="32">PRINT</text>
      <text class="print-s-logo__pivot" x="180" y="32">S</text>
      <path class="print-s-logo__rule" d="M64 39H322" />
      <path class="print-s-logo__cursor" d="M64 39H102" />
      <text
        v-for="(suffix, index) in suffixes"
        :key="suffix"
        class="print-s-logo__suffix"
        :class="{ 'print-s-logo__suffix--active': index === activeSuffixIndex }"
        x="204"
        y="32"
      >
        {{ suffix }}
      </text>
    </g>
  </svg>
</template>

<style scoped>
@font-face {
  font-family: 'Satoshi';
  font-style: normal;
  font-weight: 300 900;
  font-display: swap;
  src: url('./fonts/satoshi-variable.woff2') format('woff2');
}

.print-s-logo {
  --psl-font: 'Satoshi', 'Inter', 'Helvetica Neue', Arial, sans-serif;
  --psl-accent: var(--color-accent, #1473e6);
  --psl-accent-dim: var(--color-accent-dim, #0d5cc4);
  --psl-accent-suffix: #ffe44d;
  --psl-transition: v-bind(transitionMs + 'ms');
  display: block;
  width: auto;
  min-width: max-content;
  height: auto;
  overflow: visible;
}

.print-s-logo--dark {
  --psl-ink: var(--color-ink, #e7e7e7);
  --psl-rule: var(--color-edge-2, #4d4d4d);
  --psl-muted: var(--color-ink-dim, #969696);
}

.print-s-logo--light {
  --psl-ink: #101010;
  --psl-rule: #b7b7b7;
  --psl-muted: #686868;
}

/* suffix 黄色（#ffe44d）仅适合深色背景；浅色主题下白底不可读，改用品牌深蓝 */
:global(html[theme-mode='light']) .print-s-logo {
  --psl-accent-suffix: var(--color-accent-dim, #0d5cc4);
}

.print-s-logo__mark-fill {
  fill: var(--psl-accent);
}

.print-s-logo__mark-cut,
.print-s-logo__mark-notch {
  fill: none;
  stroke: #fff;
  stroke-linecap: square;
  stroke-linejoin: miter;
}

.print-s-logo__mark-cut {
  stroke-width: 5;
}

.print-s-logo__mark-notch {
  stroke: var(--psl-accent-dim);
  stroke-width: 3;
}

.print-s-logo__mark-dot {
  fill: var(--psl-ink);
  animation: print-s-logo-blink 2.8s steps(2, jump-none) infinite;
}

.print-s-logo__word,
.print-s-logo__pivot {
  font-family: var(--psl-font);
  font-size: 2rem;
  dominant-baseline: alphabetic;
  letter-spacing: 0.08em;
}

.print-s-logo__word {
  fill: var(--psl-ink);
  font-weight: 600;
}

.print-s-logo__pivot {
  fill: var(--psl-accent);
  font-weight: 900;
  letter-spacing: 0;
}

.print-s-logo__rule,
.print-s-logo__cursor {
  fill: none;
  stroke-linecap: square;
}

.print-s-logo__rule {
  stroke: var(--psl-rule);
  stroke-width: 2;
}

.print-s-logo__cursor {
  stroke: var(--psl-accent);
  stroke-width: 4;
  stroke-dasharray: 40;
  animation: print-s-logo-cursor var(--psl-transition) ease-in-out infinite
    alternate;
}

.print-s-logo__suffix {
  fill: var(--psl-accent-suffix);
  font-family: var(--psl-font);
  font-size: 1.6rem;
  letter-spacing: 0.05em;
  font-weight: 900;
  text-transform: lowercase;
  opacity: 0;
  transform: translateX(4rem);
  transition:
    opacity var(--psl-transition) ease,
    transform var(--psl-transition) ease;
}

.print-s-logo__suffix--active {
  opacity: 1;
  transform: translateX(0);
}

@keyframes print-s-logo-cursor {
  from {
    stroke-dashoffset: 34;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes print-s-logo-blink {
  0%,
  35% {
    opacity: 1;
  }
  36%,
  100% {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .print-s-logo__mark-dot,
  .print-s-logo__cursor,
  .print-s-logo__suffix {
    animation: none;
    transition: none;
  }
}
</style>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { beginGuideDrag } from '@/designer/interactions/guides'
import { getStageService } from '@/designer/services/stage-service'
import { RULER_THICKNESS_PX } from '@/designer/stores/types'

const props = defineProps<{
  orientation: 'horizontal' | 'vertical'
}>()

const store = useEditorContext().store()
const canvasRef = ref<HTMLCanvasElement | null>(null)
let resizeObserver: null | ResizeObserver = null
let themeObserver: MutationObserver | null = null

function draw(): void {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  const dpr = window.devicePixelRatio || 1
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (
    canvas.width !== Math.round(width * dpr) ||
    canvas.height !== Math.round(height * dpr)
  ) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const colors = getComputedStyle(canvas)
  ctx.fillStyle = colors.getPropertyValue('--color-panel').trim()
  ctx.fillRect(0, 0, width, height)

  const horizontal = props.orientation === 'horizontal'
  const pxPerMm = (96 / 25.4) * store.view.zoom
  const scroll = horizontal
    ? store.view.scrollPos.left
    : store.view.scrollPos.top
  const trackLength = horizontal ? width : height
  // 标尺厚度 = 滚动容器的内边距：内容原点（0mm）在标尺画布上位于
  // RULER_THICKNESS_PX - scroll 处，刻度与光标都必须带上这段偏移才能对准真实坐标
  const originOffset = RULER_THICKNESS_PX

  // 刻度步长：从常用阶梯中选出最小可见刻度；主刻度取其次级阶梯
  const ladder = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
  const minor =
    ladder.find((step) => {
      return step * pxPerMm >= 7
    }) ?? 2000
  const major = minor * 5 * pxPerMm >= 34 ? minor * 5 : minor * 10

  // 刻度以活动页面（画板）左上角为 0，标签即页面局部坐标；全局位置只用于定位刻度
  const pageOrigin = store.view.originOf(
    store.scope.active?.id ?? store.page.activeId,
  )
  let axisOrigin = 0
  if (pageOrigin) {
    axisOrigin = horizontal ? pageOrigin.x : pageOrigin.y
  }
  const startMm = (scroll - originOffset) / pxPerMm - axisOrigin
  const endMm = (scroll + trackLength - originOffset) / pxPerMm - axisOrigin
  const firstTick = Math.floor(startMm / minor) * minor

  ctx.strokeStyle = colors.getPropertyValue('--color-edge-2').trim()
  ctx.fillStyle = colors.getPropertyValue('--color-ink-dim').trim()
  ctx.lineWidth = 1
  ctx.font = '9px "Segoe UI", sans-serif'
  ctx.textBaseline = 'top'

  for (let mmValue = firstTick; mmValue <= endMm + minor; mmValue += minor) {
    // 允许负刻度：画布留白巨大，原点左侧（负坐标）的 pasteboard 同样需要标尺
    const position = (mmValue + axisOrigin) * pxPerMm - scroll + originOffset
    const isMajor = Math.abs(mmValue % major) < 1e-6
    const tickLength = isMajor ? 9 : 5
    ctx.beginPath()
    if (horizontal) {
      const x = Math.round(position) + 0.5
      ctx.moveTo(x, RULER_THICKNESS_PX - tickLength)
      ctx.lineTo(x, RULER_THICKNESS_PX)
    } else {
      const y = Math.round(position) + 0.5
      ctx.moveTo(RULER_THICKNESS_PX - tickLength, y)
      ctx.lineTo(RULER_THICKNESS_PX, y)
    }
    ctx.stroke()

    if (isMajor) {
      const label = String(Math.round(mmValue))
      if (horizontal) {
        ctx.textAlign = 'left'
        ctx.fillText(label, position + 3, 3)
      } else {
        ctx.save()
        ctx.translate(3, position + 2)
        ctx.rotate(-Math.PI / 2)
        ctx.textAlign = 'right'
        ctx.fillText(label, 0, 0)
        ctx.restore()
      }
    }
  }

  // 光标指示线
  const cursor = store.view.cursorContent
  if (cursor) {
    const cursorMm = horizontal ? cursor.x : cursor.y
    const position = cursorMm * pxPerMm - scroll + originOffset
    if (position >= 0 && position <= trackLength) {
      ctx.strokeStyle = colors.getPropertyValue('--color-accent').trim()
      ctx.beginPath()
      if (horizontal) {
        ctx.moveTo(position + 0.5, 0)
        ctx.lineTo(position + 0.5, RULER_THICKNESS_PX)
      } else {
        ctx.moveTo(0, position + 0.5)
        ctx.lineTo(RULER_THICKNESS_PX, position + 0.5)
      }
      ctx.stroke()
    }
  }
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) {
    return
  }
  // 参考线锁定时禁止拖出新建（同 PS「锁定参考线」）
  if (store.view.settings.guidesLocked) {
    return
  }
  const content = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    store.view.zoom,
  )
  const isHorizontal = props.orientation === 'horizontal'
  // 画布留白巨大，标尺按下的投影常落在页面范围之外（标尺固定在视口顶部而页面在滚动内容中）。
  // 因此沿标尺延伸方向选页：水平标尺看指针投影落在哪页的 x 范围、垂直标尺看 y 范围；
  // 都未命中时回退到当前活动页（同 PS：从标尺可拖出参考线到画布任意位置）。
  const layout =
    store.view.pageLayouts.find((item) => {
      return isHorizontal
        ? content.x >= item.x && content.x <= item.x + item.page.width
        : content.y >= item.y && content.y <= item.y + item.page.height
    }) ?? store.view.getLayout(store.scope.active?.id ?? '')
  if (!layout) {
    return
  }
  const local = store.view.toLocal(layout.page.id, content)
  if (!local) {
    return
  }
  const position = isHorizontal ? local.y : local.x

  // 保留页面外的起始位置，松手时由拖拽交互判断是否保留参考线。
  const guide = store.guide.add(
    layout.page.id,
    isHorizontal ? 'horizontal' : 'vertical',
    position,
    { transient: true },
  )
  if (!guide) {
    return
  }
  store.scope.activate(layout.page.id)
  beginGuideDrag(store, event, layout.page, guide, { discardIfUnmoved: true })
}

watchEffect(() => {
  void store.view.scrollPos.left
  void store.view.scrollPos.top
  void store.view.zoom
  void store.view.cursorContent?.x
  void store.view.cursorContent?.y
  draw()
})

onMounted(() => {
  themeObserver = new MutationObserver(draw)
  themeObserver.observe(document.documentElement, {
    attributeFilter: ['theme-mode'],
    attributes: true,
  })
  const canvas = canvasRef.value
  if (canvas) {
    resizeObserver = new ResizeObserver(() => {
      draw()
    })
    resizeObserver.observe(canvas)
  }
})

onBeforeUnmount(() => {
  themeObserver?.disconnect()
  themeObserver = null
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="block bg-panel"
    :class="
      orientation === 'horizontal'
        ? 'h-5 w-full [box-shadow:0_3px_6px_-1px_var(--color-shadow-strong)]'
        : 'h-full w-5 [box-shadow:3px_0_6px_-1px_var(--color-shadow-strong)]'
    "
    @pointerdown="onPointerDown"
  ></canvas>
</template>

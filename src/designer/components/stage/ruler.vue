<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'

import { clamp } from '@/core/units'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginGuideDrag } from '@/designer/interactions/guides'
import { contentMmFromClient } from '@/designer/services/stage-service'

const props = defineProps<{
  orientation: 'horizontal' | 'vertical'
}>()

const RULER_THICKNESS = 20

const store = useEditorContext().store()
const canvasRef = ref<HTMLCanvasElement | null>(null)
let resizeObserver: null | ResizeObserver = null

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
  ctx.fillStyle = '#26262b'
  ctx.fillRect(0, 0, width, height)

  const horizontal = props.orientation === 'horizontal'
  const pxPerMm = (96 / 25.4) * store.view.zoom
  const scroll = horizontal
    ? store.view.scrollPos.left
    : store.view.scrollPos.top
  const trackLength = horizontal ? width : height
  // 标尺厚度 = 滚动容器的内边距：内容原点（0mm）在标尺画布上位于
  // RULER_THICKNESS - scroll 处，刻度与光标都必须带上这段偏移才能对准真实坐标
  const originOffset = RULER_THICKNESS

  // 刻度步长：从常用阶梯中选出最小可见刻度；主刻度取其次级阶梯
  const ladder = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
  const minor =
    ladder.find(function (step) {
      return step * pxPerMm >= 7
    }) ?? 2000
  const major = minor * 5 * pxPerMm >= 34 ? minor * 5 : minor * 10

  const startMm = (scroll - originOffset) / pxPerMm
  const endMm = (scroll + trackLength - originOffset) / pxPerMm
  const firstTick = Math.floor(startMm / minor) * minor

  ctx.strokeStyle = '#55555f'
  ctx.fillStyle = '#8f8f9a'
  ctx.lineWidth = 1
  ctx.font = '9px "Segoe UI", sans-serif'
  ctx.textBaseline = 'top'

  for (let mmValue = firstTick; mmValue <= endMm + minor; mmValue += minor) {
    // 允许负刻度：画布留白巨大，原点左侧（负坐标）的 pasteboard 同样需要标尺
    const position = mmValue * pxPerMm - scroll + originOffset
    const isMajor = Math.abs(mmValue % major) < 1e-6
    const tickLength = isMajor ? 9 : 5
    ctx.beginPath()
    if (horizontal) {
      const x = Math.round(position) + 0.5
      ctx.moveTo(x, RULER_THICKNESS - tickLength)
      ctx.lineTo(x, RULER_THICKNESS)
    } else {
      const y = Math.round(position) + 0.5
      ctx.moveTo(RULER_THICKNESS - tickLength, y)
      ctx.lineTo(RULER_THICKNESS, y)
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
      ctx.strokeStyle = '#4f7cff'
      ctx.beginPath()
      if (horizontal) {
        ctx.moveTo(position + 0.5, 0)
        ctx.lineTo(position + 0.5, RULER_THICKNESS)
      } else {
        ctx.moveTo(0, position + 0.5)
        ctx.lineTo(RULER_THICKNESS, position + 0.5)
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
  const content = contentMmFromClient(
    event.clientX,
    event.clientY,
    store.view.zoom,
  )
  const isHorizontal = props.orientation === 'horizontal'
  // 画布留白巨大，标尺按下的投影常落在页面范围之外（标尺固定在视口顶部而页面在滚动内容中）。
  // 因此沿标尺延伸方向选页：水平标尺看指针投影落在哪页的 x 范围、垂直标尺看 y 范围；
  // 都未命中时回退到当前活动页（同 PS：从标尺可拖出参考线到画布任意位置）。
  let layout =
    store.view.pageLayouts.find(function (item) {
      return isHorizontal
        ? content.x >= item.x && content.x <= item.x + item.page.width
        : content.y >= item.y && content.y <= item.y + item.page.height
    }) ?? store.view.getLayout(store.page.activeId)
  if (!layout) {
    return
  }
  const extent = isHorizontal ? layout.page.height : layout.page.width
  const raw = isHorizontal ? content.y - layout.y : content.x - layout.x
  const position = clamp(raw, 0, extent)
  const guide = store.guide.add(
    layout.page.id,
    isHorizontal ? 'horizontal' : 'vertical',
    position,
    { transient: true },
  )
  if (!guide) {
    return
  }
  store.page.setActive(layout.page.id)
  beginGuideDrag(event, layout.page, guide)
}

onMounted(function () {
  const canvas = canvasRef.value
  if (canvas) {
    resizeObserver = new ResizeObserver(function () {
      draw()
    })
    resizeObserver.observe(canvas)
  }
})

onBeforeUnmount(function () {
  resizeObserver?.disconnect()
  resizeObserver = null
})

watchEffect(function () {
  void store.view.scrollPos.left
  void store.view.scrollPos.top
  void store.view.zoom
  void store.view.cursorContent?.x
  void store.view.cursorContent?.y
  draw()
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="block bg-panel"
    :class="
      orientation === 'horizontal' ? 'h-[20px] w-full' : 'h-full w-[20px]'
    "
    @pointerdown="onPointerDown"
  ></canvas>
</template>

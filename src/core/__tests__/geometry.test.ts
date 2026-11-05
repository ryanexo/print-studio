import { describe, expect, it } from 'vitest'

import {
  pointsDirectionDeg,
  pointsSpanLength,
  segmentEndpointAtAngle,
  segmentEndpointAtLength,
  snapSegmentAngle,
  snapSegmentLength,
} from '../geometry'
import { round } from '../units'

describe('pointsSpanLength', () => {
  it('计算首末点直线距离', () => {
    const length = pointsSpanLength([
      { x: 0, y: 0 },
      { x: 3, y: 4 },
    ])
    expect(length).toBe(5)
  })

  it('点数不足时返回 0', () => {
    expect(pointsSpanLength([])).toBe(0)
    expect(pointsSpanLength([{ x: 1, y: 1 }])).toBe(0)
  })
})

describe('snapSegmentAngle', () => {
  it('网格邻域内消除方向角舍入尾巴：录入 1° 实存角度两位小数精确为 1', () => {
    // 模拟端点两位小数存储后的方向角 0.9976…（bug 原始报告的复现值）
    const snapped = snapSegmentAngle(
      { x: 20.01, y: 33.02 },
      { x: 189.99, y: 35.98 },
      1,
    )
    const derivedDeg = pointsDirectionDeg([{ x: 20.01, y: 33.02 }, snapped])
    expect(derivedDeg).toBeCloseTo(1, 2)
  })

  it('已精确时不移动末点', () => {
    const last = { x: 110, y: 34.5 }
    const snapped = snapSegmentAngle({ x: 20, y: 34.5 }, last, 0)
    expect(snapped).toEqual(last)
  })

  it('±180° 两侧的残差按最短弧计算（左向线不因线性差噪声跑偏）', () => {
    // 左向线方向角落在 ±180° 分界：derive 与 target 分居两侧时
    // 线性残差 ≈360，必须按归一化后的最短弧比较
    const snapped = snapSegmentAngle(
      { x: 110.01, y: 34.5 },
      { x: -189.99, y: 34.52 },
      180,
    )
    const derivedDeg = pointsDirectionDeg([{ x: 110.01, y: 34.5 }, snapped])
    expect(Math.abs(derivedDeg)).toBeGreaterThan(90)
    expect(Math.abs(Math.abs(derivedDeg) - 180)).toBeLessThan(0.5)
  })

  it('零长度线（首末重合）不崩，末点至多移动一格', () => {
    const last = { x: 55.55, y: 66.66 }
    const snapped = snapSegmentAngle({ x: 55.55, y: 66.66 }, last, 45)
    // 首末重合时任意方向都可通过一格微调达成，允许末点移动但不超过一个格步对角
    expect(Math.hypot(snapped.x - last.x, snapped.y - last.y)).toBeLessThan(
      0.02,
    )
  })

  it('负坐标场景吸附方向正确', () => {
    const snapped = snapSegmentAngle(
      { x: -50.02, y: -30.01 },
      { x: 49.98, y: -29.97 },
      0,
    )
    const derivedDeg = pointsDirectionDeg([{ x: -50.02, y: -30.01 }, snapped])
    // 0.01mm 网格在 100mm 线长上的角分辨率约 0.006°，九邻域最优残差应远小于 0.05°
    expect(Math.abs(derivedDeg)).toBeLessThan(0.05)
    // 结果落在 0.01 网格上
    expect(Number(snapped.x.toFixed(2))).toBe(snapped.x)
    expect(Number(snapped.y.toFixed(2))).toBe(snapped.y)
  })
})

describe('snapSegmentLength', () => {
  it('网格邻域内消除长度舍入尾巴：45° 斜线录入 150 实存长度两位小数精确为 150', () => {
    // 调用方先把末点放到理想位置（首点 + 方向 × 目标长）并舍入到两位小数，
    // snap 只负责消除舍入残差
    const first = { x: 44.9, y: -25.6 }
    const roundedIdealLast = { x: 150.97, y: 80.47 }
    const snapped = snapSegmentLength(first, roundedIdealLast, 150)
    const derivedLength = pointsSpanLength([first, snapped])
    expect(derivedLength).toBeCloseTo(150, 2)
  })

  it('水平线理想落点已在网格上时保持不动', () => {
    const snapped = snapSegmentLength(
      { x: 20, y: 34.5 },
      { x: 170, y: 34.5 },
      150,
    )
    expect(snapped).toEqual({ x: 170, y: 34.5 })
  })

  it('零长度线不崩，末点至多移动一格', () => {
    const last = { x: 12.34, y: 56.78 }
    const snapped = snapSegmentLength({ x: 12.34, y: 56.78 }, last, 100)
    expect(Math.hypot(snapped.x - last.x, snapped.y - last.y)).toBeLessThan(
      0.02,
    )
  })
})

describe('segmentEndpointAtLength', () => {
  it('水平线改长度：首点与 y 不动，长度两位小数精确', () => {
    const first = { x: 20.01, y: 33.02 }
    const last = segmentEndpointAtLength(first, { x: 120.01, y: 33.02 }, 150)
    expect(last.y).toBe(first.y)
    expect(pointsSpanLength([first, last])).toBeCloseTo(150, 2)
    expect(Number(last.x.toFixed(2))).toBe(last.x)
  })

  it('斜线改长度保持方向角不变', () => {
    const first = { x: 44.9, y: -25.6 }
    const before = { x: 150.97, y: 80.47 }
    const beforeDeg = pointsDirectionDeg([first, before])
    const last = segmentEndpointAtLength(first, before, 150)
    expect(pointsDirectionDeg([first, last])).toBeCloseTo(beforeDeg, 2)
    expect(pointsSpanLength([first, last])).toBeCloseTo(150, 2)
  })

  it('零长度线（首末重合）按水平方向展开，不崩', () => {
    const first = { x: 55.55, y: 66.66 }
    const last = segmentEndpointAtLength(first, first, 100)
    expect(pointsSpanLength([first, last])).toBeCloseTo(100, 2)
    expect(last.y).toBe(first.y)
  })
})

describe('segmentEndpointAtAngle', () => {
  it('水平线改角度 45°：长度不变，方向角两位小数精确', () => {
    const first = { x: 20, y: 34.5 }
    const last = segmentEndpointAtAngle(first, { x: 170, y: 34.5 }, 45)
    expect(pointsDirectionDeg([first, last])).toBeCloseTo(45, 2)
    // 45° × 150mm 的精确落点不在 0.01mm 网格上（150/√2 为无理数），
    // 吸附保证被编辑的角度精确，长度残差压在网格对角内
    expect(Math.abs(pointsSpanLength([first, last]) - 150)).toBeLessThan(0.02)
  })

  it('±180° 分界：左向线保持长度改角度不跑偏', () => {
    const first = { x: 110.01, y: 34.5 }
    const last = segmentEndpointAtAngle(first, { x: -39.99, y: 34.52 }, 180)
    const derivedDeg = pointsDirectionDeg([first, last])
    expect(Math.abs(Math.abs(derivedDeg) - 180)).toBeLessThan(0.5)
    expect(pointsSpanLength([first, last])).toBeCloseTo(
      pointsSpanLength([first, { x: -39.99, y: 34.52 }]),
      2,
    )
  })

  it('负坐标场景：末点落在 0.01mm 网格上', () => {
    const first = { x: -50.02, y: -30.01 }
    const last = segmentEndpointAtAngle(first, { x: 49.98, y: -29.97 }, -90)
    expect(pointsDirectionDeg([first, last])).toBeCloseTo(-90, 2)
    expect(Number(last.x.toFixed(2))).toBe(last.x)
    expect(Number(last.y.toFixed(2))).toBe(last.y)
  })
})

describe('角度录入不联动长度', () => {
  it('连续 1° 步进改角度：显示长度保持不变（无累积漂移）', () => {
    let points = [
      { x: 30, y: 40 },
      { x: 110, y: 40 },
    ]
    const before = round(pointsSpanLength(points))
    for (let angle = 1; angle <= 30; angle += 1) {
      points = [points[0], segmentEndpointAtAngle(points[0], points[1], angle)]
      expect(round(pointsSpanLength(points))).toBe(before)
    }
  })

  it('键入中间角度再落到目标（4 → 45）：显示长度不变，角度两位小数精确', () => {
    // 数字输入框逐键写入：中间值 4° 的端点舍入残差不得带进最终 45° 的长度
    let points = [
      { x: 30, y: 40 },
      { x: 110, y: 40 },
    ]
    const before = round(pointsSpanLength(points))
    for (const angle of [4, 45]) {
      points = [points[0], segmentEndpointAtAngle(points[0], points[1], angle)]
      expect(round(pointsSpanLength(points))).toBe(before)
    }
    expect(round(pointsDirectionDeg(points), 2)).toBe(45)
  })

  it('斜向线的角度编辑同样不改变显示长度', () => {
    let points = [
      { x: 44.9, y: -25.6 },
      { x: 150.97, y: 80.47 },
    ]
    const before = round(pointsSpanLength(points))
    for (const angle of [10, 95, 178, -45]) {
      points = [points[0], segmentEndpointAtAngle(points[0], points[1], angle)]
      expect(round(pointsSpanLength(points))).toBe(before)
    }
  })
})

describe('长度录入不联动角度', () => {
  it('连续改长度：显示角度保持不变', () => {
    let points = [
      { x: 30, y: 40 },
      { x: 110, y: 40 },
    ]
    for (const length of [100, 64.5, 120]) {
      points = [
        points[0],
        segmentEndpointAtLength(points[0], points[1], length),
      ]
      expect(round(pointsDirectionDeg(points), 2)).toBe(0)
      expect(round(pointsSpanLength(points))).toBe(length)
    }
  })
})

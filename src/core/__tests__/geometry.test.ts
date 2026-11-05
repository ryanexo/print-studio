import { describe, expect, it } from 'vitest'

import {
  pointsDirectionDeg,
  pointsSpanLength,
  snapSegmentAngle,
  snapSegmentLength,
} from '../geometry'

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
    const derivedDeg = pointsDirectionDeg([
      { x: 20.01, y: 33.02 },
      snapped,
    ])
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
    expect(Math.hypot(snapped.x - last.x, snapped.y - last.y)).toBeLessThan(0.02)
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
    expect(Math.hypot(snapped.x - last.x, snapped.y - last.y)).toBeLessThan(0.02)
  })
})

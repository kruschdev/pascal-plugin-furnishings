import { describe, expect, test } from 'bun:test'
import { buildFurnishingsPascalBom, buildFurnishingsSchedule } from '../furnishings/schedule'

describe('pascal-plugin-furnishings BOM adapter regressions', () => {
  test('guards Object.prototype plant maturity lookup from poisoning dimensionsLabel with NaN', () => {
    const sched = buildFurnishingsSchedule({
      p1: {
        id: 'p1',
        type: 'furnishings:plant',
        plantKind: 'olive-tree',
        maturity: 'constructor' as any,
        canopyRadiusM: 1.0,
        heightM: 2.5,
      },
    })
    expect(sched.rows.length).toBe(1)
    expect(sched.rows[0]?.dimensionsLabel).not.toContain('NaN')

    const frag = buildFurnishingsPascalBom({
      p1: {
        id: 'p1',
        type: 'furnishings:plant',
        plantKind: 'olive-tree',
        maturity: 'constructor' as any,
      },
    })
    expect(frag.lines.length).toBe(1)
    expect(Number.isFinite(frag.lines[0]!.cost.extendedMaterialUsd)).toBe(true)
  })
})

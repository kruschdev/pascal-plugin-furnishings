import { describe, expect, test } from 'bun:test'
import { Box3, BufferGeometry, Mesh } from 'three'
import { buildPlantCad } from '../cad/plants-geometry'
import { FurnishingsPlantNode } from '../nodes/plant'
import {
  estimateAllometricCrownDiameterM,
  inferLidarTreeSpecies,
  normalizeLidarTrees,
  planLidarLandscaping,
} from '../furnishings/lidar-landscape'
import { buildFurnishingsSchedule } from '../furnishings/schedule'

describe('lidar-landscape allometry & species inference', () => {
  test('estimateAllometricCrownDiameterM recovers realistic crowns for tall trees across biomes', () => {
    const subDiam = estimateAllometricCrownDiameterM(20, 'temperate-suburban', 101)
    const mtnDiam = estimateAllometricCrownDiameterM(20, 'mountain-conifer', 101)

    expect(subDiam).toBeGreaterThan(7.5)
    expect(subDiam).toBeLessThan(16.0)
    expect(mtnDiam).toBeGreaterThan(4.0)
    expect(mtnDiam).toBeLessThan(subDiam)

    // Deterministic for identical seed
    expect(estimateAllometricCrownDiameterM(20, 'temperate-suburban', 101)).toBe(subDiam)
  })

  test('inferLidarTreeSpecies maps strictly to supported procedural plantKinds', () => {
    const validKinds = new Set([
      'tree-oak-deciduous',
      'tree-pine-evergreen',
      'tree-cypress-columnar',
      'tree-olive-ornamental',
      'tree-maple-japanese',
      'tree-palm-fan',
    ])

    const tallColumnar = inferLidarTreeSpecies(12, 2.2, 'socal-hillside', 7)
    expect(tallColumnar.plantKind).toBe('tree-cypress-columnar')
    expect(validKinds.has(tallColumnar.plantKind)).toBe(true)

    const coastalPalm = inferLidarTreeSpecies(14, 4.2, 'socal-coastal', 12)
    expect(coastalPalm.plantKind).toBe('tree-palm-fan')
    expect(validKinds.has(coastalPalm.plantKind)).toBe(true)

    const smallOrnamental = inferLidarTreeSpecies(5.2, 3.8, 'socal-hillside', 1)
    expect(validKinds.has(smallOrnamental.plantKind)).toBe(true)

    const broadShade = inferLidarTreeSpecies(18, 12.5, 'temperate-suburban', 42)
    expect(broadShade.plantKind).toBe('tree-oak-deciduous')
  })
})

describe('normalizeLidarTrees & planLidarLandscaping', () => {
  test('recovers 1.5m CHM floor on tall legacy LAZ trees and aligns baseYM to scene datum', () => {
    const trees = normalizeLidarTrees(
      {
        source: { sceneAlignment: { sceneDatumElevM: 120.0 } },
        trees: [
          {
            id: 'laz-1',
            xM: 8.5,
            zM: -11.2,
            heightM: 22.4,
            crownDiameterM: 1.5, // Legacy sparse LAZ watershed floor
            insideParcel: true,
            groundElevM: 121.75,
          },
          {
            id: 'laz-measured',
            xM: -6.0,
            zM: 9.0,
            heightM: 9.5,
            crownDiameterM: 6.4,
            insideParcel: true,
            groundElevM: 119.5,
          },
        ],
      },
      { biome: 'carolina-piedmont' },
    )

    expect(trees).toHaveLength(2)
    const recovered = trees[0]!
    expect(recovered.crownWasEstimated).toBe(true)
    expect(recovered.crownDiameterM).toBeGreaterThan(7.0)
    expect(recovered.crownRadiusM).toBeCloseTo(recovered.crownDiameterM / 2, 2)
    expect(recovered.baseYM).toBeCloseTo(1.75, 3)
    expect(recovered.isExistingCanopy).toBe(true)

    const measured = trees[1]!
    expect(measured.crownWasEstimated).toBe(false)
    expect(measured.crownDiameterM).toBe(6.4)
    expect(measured.baseYM).toBeCloseTo(-0.5, 3)
  })

  test('planLidarLandscaping partitions parcel vs context, filters building collisions, and deduplicates peaks', () => {
    const parcel: [number, number][] = [
      [-15, -20],
      [15, -20],
      [15, 20],
      [-15, 20],
    ]
    const houseFootprint: [number, number][] = [
      [-6, -5],
      [6, -5],
      [6, 5],
      [-6, 5],
    ]

    const result = planLidarLandscaping({
      parcelPolygon: parcel,
      buildingFootprints: [houseFootprint],
      biome: 'socal-hillside',
      sampleElevationY: (x, z) => (x + z) * 0.05,
      lidarPayload: {
        trees: [
          // False roof chimney return inside house footprint -> filtered out
          { id: 'roof-fp', xM: 0, zM: 0, heightM: 11.0, crownDiameterM: 3.0 },
          // Tall backyard coast live oak (hits sparse 1.5m crown floor)
          { id: 'back-oak', xM: -9, zM: 13, heightM: 19.5, crownDiameterM: 1.5 },
          // Sub-meter duplicate CHM peak right next to back-oak -> deduplicated
          { id: 'back-oak-dup', xM: -8.6, zM: 12.8, heightM: 17.2, crownDiameterM: 1.5 },
          // Front ornamental tree
          { id: 'front-olive', xM: 8, zM: -12, heightM: 5.8, crownDiameterM: 4.4 },
          // Neighboring context tree outside parcel
          { id: 'neighbor-pine', xM: 21, zM: 6, heightM: 24.0, crownDiameterM: 8.5 },
        ],
      },
    })

    expect(result.onLotTrees.map((t) => t.id)).toEqual(['back-oak', 'front-olive'])
    expect(result.contextTrees.map((t) => t.id)).toEqual(['neighbor-pine'])
    expect(result.summary.onLotCount).toBe(2)
    expect(result.summary.contextCount).toBe(1)
    expect(result.summary.tallestOnLotFt).toBeCloseTo(19.5 * 3.28084, 1)
    expect(result.summary.estimatedCrownCount).toBe(1)
    expect(result.onLotTrees[0]!.insideParcel).toBe(true)
    expect(result.contextTrees[0]!.insideParcel).toBe(false)
  })
})

describe('FurnishingsPlantNode schema & tall procedural CAD geometry (40-85ft)', () => {
  test('FurnishingsPlantNode accepts up to 40m height, 15m canopyRadiusM, and optional isExistingCanopy', () => {
    const parsed = FurnishingsPlantNode.parse({
      name: 'Existing LiDAR Red Oak (78 ft)',
      plantKind: 'tree-oak-deciduous',
      heightM: 23.8,
      canopyRadiusM: 13.5,
      isExistingCanopy: true,
    })
    expect(parsed.heightM).toBe(23.8)
    expect(parsed.canopyRadiusM).toBe(13.5)
    expect(parsed.isExistingCanopy).toBe(true)

    expect(() =>
      FurnishingsPlantNode.parse({
        heightM: 46,
      }),
    ).toThrow()

    // Regression: duplicate raw tree IDs colliding with suffixed IDs still stay strictly unique
    const dedupIds = normalizeLidarTrees({
      trees: [
        { id: 'a', xM: 0, zM: 0, heightM: 8 },
        { id: 'a-3', xM: 5, zM: 0, heightM: 8 },
        { id: 'a', xM: 10, zM: 0, heightM: 8 },
      ],
    })
    expect(new Set(dedupIds.map((t) => t.id)).size).toBe(3)

    expect(() =>
      FurnishingsPlantNode.parse({
        canopyRadiusM: 16,
      }),
    ).toThrow()
  })

  test('buildPlantCad renders 24m (79ft) deciduous & conifer trees grounded at y=0 with 0 NaN vertices', () => {
    for (const kind of ['tree-oak-deciduous', 'tree-pine-evergreen', 'tree-cypress-columnar', 'tree-palm-fan']) {
      const group = buildPlantCad({
        kind,
        heightM: 24.0,
        canopyRadiusM: kind === 'tree-cypress-columnar' ? 2.4 : 7.5,
        maturity: 'mature',
        season: 'summer',
        seed: 77,
      })

      let meshCount = 0
      group.traverse((obj) => {
        if (obj instanceof Mesh && obj.geometry instanceof BufferGeometry) {
          meshCount++
          const pos = obj.geometry.getAttribute('position')
          for (let i = 0; i < pos.count; i++) {
            expect(Number.isFinite(pos.getX(i))).toBe(true)
            expect(Number.isFinite(pos.getY(i))).toBe(true)
            expect(Number.isFinite(pos.getZ(i))).toBe(true)
          }
        }
      })
      expect(meshCount).toBeGreaterThan(5)

      const box = new Box3().setFromObject(group)
      expect(box.min.y).toBeGreaterThanOrEqual(-1e-4)
      expect(box.max.y).toBeGreaterThan(20.0)
      expect(box.max.y).toBeLessThanOrEqual(27.0)
    }
  })

  test('Phase 4 /audit-fix regressions: 45m palm trunk continuity, NaN sampleElevationY DTM fallback & dominant-crown CHM deduplication', () => {
    // 1. 43m palm exceeds 40m palm height (safeHeightM cap=45) and adjacent trunk segments stay connected
    const palm40 = buildPlantCad({
      kind: 'tree-palm-fan',
      heightM: 40.0,
      canopyRadiusM: 4.5,
      maturity: 'mature',
      season: 'summer',
      seed: 19,
    })
    const palm = buildPlantCad({
      kind: 'tree-palm-fan',
      heightM: 43.0,
      canopyRadiusM: 4.5,
      maturity: 'mature',
      season: 'summer',
      seed: 19,
    })
    const palm40Box = new Box3().setFromObject(palm40)
    const palmBox = new Box3().setFromObject(palm)
    expect(palmBox.max.y).toBeGreaterThan(palm40Box.max.y + 1.5)
    expect(palmBox.min.y).toBeGreaterThanOrEqual(-1e-4)

    // 2. Out-of-bounds sampleElevationY returning NaN falls back to raw.groundElevM - sceneDatumElevM
    const norm = normalizeLidarTrees(
      {
        groundDtmStats: { sceneDatumElevM: 100.0 },
        trees: [{ id: 'off1', xM: 25, zM: 25, heightM: 16, crownDiameterM: 7, groundElevM: 104.5, insideParcel: false }],
      },
      { sampleElevationY: () => Number.NaN },
    )
    expect(norm[0]!.baseYM).toBeCloseTo(4.5, 2)

    // 3. Secondary shoulder CHM peak 1.5m from a 28m (crownRadius=8m) dominant tree is deduplicated using dominant crown spacing
    const plan = planLidarLandscaping({
      lidarPayload: {
        trees: [
          { id: 'dom', xM: 10, zM: 10, heightM: 28, crownDiameterM: 16, insideParcel: true },
          { id: 'shoulder', xM: 11.5, zM: 10, heightM: 6.5, crownDiameterM: 3.8, insideParcel: true },
        ],
      },
      parcelPolygon: [[-20, -20], [20, -20], [20, 20], [-20, 20]],
      buildingFootprints: [],
    })
    expect(plan.onLotTrees).toHaveLength(1)
    expect(plan.onLotTrees[0]!.id).toBe('dom')

    // 4. Round 2: Existing surveyed / off-lot LiDAR trees (isExistingCanopy: true) are never billed in schedule
    const sched = buildFurnishingsSchedule({
      existing1: {
        id: 'existing1',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        isExistingCanopy: true,
        heightM: 22,
        canopyRadiusM: 6,
      },
      newTree1: {
        id: 'newTree1',
        type: 'furnishings:plant',
        plantKind: 'tree-maple-ornamental',
        heightM: 4.5,
        canopyRadiusM: 1.8,
      },
    })
    expect(sched.rows).toHaveLength(1)
    expect(sched.rows[0]!.nodeId).toBe('newTree1')

    // 5. Round 2: Nested { canopy: { trees } } preserves sibling outer groundDtmStats.sceneDatumElevM
    const splitPlan = planLidarLandscaping({
      lidarPayload: {
        canopy: {
          trees: [{ id: 'c1', xM: 4, zM: 5, heightM: 12, crownDiameterM: 5, groundElevM: 148.5, insideParcel: true }],
        },
        groundDtmStats: { sceneDatumElevM: 140.0 },
      },
      parcelPolygon: [[-20, -20], [20, -20], [20, 20], [-20, 20]],
      buildingFootprints: [],
    })
    expect(splitPlan.onLotTrees[0]!.baseYM).toBeCloseTo(8.5, 2)
  })
})

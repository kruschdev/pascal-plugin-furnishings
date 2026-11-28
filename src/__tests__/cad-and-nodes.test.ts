import { describe, expect, test } from 'bun:test'
import { Box3, type BufferGeometry, type Mesh } from 'three'
import { FURNISHINGS_CAD_CATALOG, buildPlantCad } from '../cad'
import { FURNISHINGS_CATALOG } from '../furnishings'
import {
  FurnishingsElectronicsNode,
  FurnishingsItemNode,
  FurnishingsPlantNode,
  buildFurnishingsElectronicsFloorplan,
  buildFurnishingsElectronicsGeometry,
  buildFurnishingsItemFloorplan,
  buildFurnishingsItemGeometry,
  buildFurnishingsPlantFloorplan,
  buildFurnishingsPlantGeometry,
} from '../render'

function inspectGroup(group: ReturnType<typeof FURNISHINGS_CAD_CATALOG[number]['build']>) {
  let meshCount = 0
  let nanVertices = 0
  group.traverse((obj) => {
    const m = obj as Mesh
    if (!m.isMesh) return
    meshCount += 1
    const geo = m.geometry as BufferGeometry
    const pos = geo.getAttribute('position')
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          nanVertices += 1
        }
      }
    }
  })
  const box = new Box3().setFromObject(group)
  return { meshCount, nanVertices, box }
}

describe('Procedural Three.js CAD Engine & Pascal Scene Nodes', () => {
  test('all 83 CAD models build non-empty geometry with 0 NaN vertices and grounded bounds', () => {
    expect(FURNISHINGS_CAD_CATALOG.length).toBe(83)
    expect(FURNISHINGS_CAD_CATALOG.length).toBe(FURNISHINGS_CATALOG.length)

    for (const part of FURNISHINGS_CAD_CATALOG) {
      const group = part.build()
      const { meshCount, nanVertices, box } = inspectGroup(group)
      expect(meshCount).toBeGreaterThan(0)
      expect(nanVertices).toBe(0)
      expect(box.isEmpty()).toBe(false)
      expect(box.min.y).toBeGreaterThanOrEqual(-0.02)
    }
  })

  test('deciduous trees respond to seasons (summer lush vs winter bare branches) with deterministic seeds', () => {
    const oakSummerA = buildPlantCad({ kind: 'tree-oak-deciduous', heightM: 6.4, canopyRadiusM: 2.4, season: 'summer', seed: 101 })
    const oakSummerB = buildPlantCad({ kind: 'tree-oak-deciduous', heightM: 6.4, canopyRadiusM: 2.4, season: 'summer', seed: 101 })
    const oakWinter = buildPlantCad({ kind: 'tree-oak-deciduous', heightM: 6.4, canopyRadiusM: 2.4, season: 'winter', seed: 101 })

    const sumA = inspectGroup(oakSummerA)
    const sumB = inspectGroup(oakSummerB)
    const win = inspectGroup(oakWinter)

    expect(sumA.meshCount).toBe(sumB.meshCount)
    // Winter deciduous drops leaf canopy clusters, leaving sculptural trunk & branches
    expect(win.meshCount).toBeLessThan(sumA.meshCount)
    expect(win.meshCount).toBeGreaterThanOrEqual(5)
  })

  test('node geometry builders emit local-space children (no double-transform) and fresh materials per build', () => {
    const sofaA = FurnishingsItemNode.parse({ id: 'frnitm_a', position: [4, 0, 5], rotation: Math.PI / 2, itemKind: 'sofa-3seat' })
    const sofaB = FurnishingsItemNode.parse({ id: 'frnitm_b', position: [-2, 0, 1], rotation: 0, itemKind: 'sofa-3seat' })
    const geoA = buildFurnishingsItemGeometry(sofaA)
    const geoB = buildFurnishingsItemGeometry(sofaB)

    // Local-space root must stay at (0,0,0) so Pascal ParametricNodeRenderer doesn't double-apply transforms
    expect(geoA.position.x).toBe(0)
    expect(geoA.position.z).toBe(0)

    const matsA = new Set<unknown>()
    geoA.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh && m.material) matsA.add(m.material)
    })
    let sharedMat = false
    geoB.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh && m.material && matsA.has(m.material)) sharedMat = true
    })
    expect(sharedMat).toBe(false)

    // Floorplan symbols for all 3 placeable node kinds
    const fpItem = buildFurnishingsItemFloorplan(sofaA)
    expect(fpItem.kind).toBe('group')

    const tv = FurnishingsElectronicsNode.parse({ id: 'frnav_1', itemKind: 'tv-oled-wall', screenDiagonalIn: 77 })
    const tvGeo = buildFurnishingsElectronicsGeometry(tv)
    expect(inspectGroup(tvGeo).meshCount).toBeGreaterThan(1)
    expect(buildFurnishingsElectronicsFloorplan(tv).kind).toBe('group')

    const oak = FurnishingsPlantNode.parse({ id: 'frnplt_1', plantKind: 'tree-oak-deciduous', season: 'autumn' })
    const oakGeo = buildFurnishingsPlantGeometry(oak)
    expect(inspectGroup(oakGeo).meshCount).toBeGreaterThan(8)
    expect(buildFurnishingsPlantFloorplan(oak).kind).toBe('group')
  })
})

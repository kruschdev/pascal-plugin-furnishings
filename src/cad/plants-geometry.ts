/**
 * Clean-Room MIT Deterministic Procedural 3D Botanical Engine (15 Trees, Bushes, Hedges & Houseplants).
 *
 * Uses a seeded PRNG (`mulberry32`) so identical seeds always emit identical organic branch angles
 * and foliage clusters with 0 NaN vertices, seasonal deciduous palettes (spring/summer/autumn/winter),
 * maturity scaling, and configurable pot/planter geometry. Zero React or `@pascal-app/*` imports.
 */

import {
  Box3,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  type MeshStandardMaterial,
  SphereGeometry,
} from 'three'
import {
  PLANT_MATURITY_SCALE,
  type PlantMaturity,
  type PlantSeason,
  type PotStyle,
} from '../furnishings/types'
import { createFurnishingsMaterialPool } from './materials'

export type PlantCadParams = {
  readonly kind: string
  readonly heightM: number
  readonly canopyRadiusM: number
  readonly maturity?: PlantMaturity
  readonly season?: PlantSeason
  readonly potStyle?: PotStyle
  readonly seed?: number
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function resolveDeciduousPalette(kind: string, season: PlantSeason): readonly string[] {
  if (kind === 'tree-maple-japanese') {
    if (season === 'spring') return ['#b83b3b', '#c95248', '#8f2930']
    if (season === 'summer') return ['#88202a', '#9e2b35', '#6e1922']
    if (season === 'autumn') return ['#dc2626', '#ea580c', '#b91c1c']
    return [] // bare branches in winter
  }
  if (season === 'spring') return ['#65a30d', '#84cc16', '#4d7c0f']
  if (season === 'summer') return ['#2e6f34', '#3d8542', '#235728']
  if (season === 'autumn') return ['#d97706', '#c2410c', '#eab308']
  return [] // bare branches in winter
}

function buildPlanterPot(
  parent: Group,
  potStyle: PotStyle,
  radius: number,
  height: number,
  pool: ReturnType<typeof createFurnishingsMaterialPool>,
): number {
  if (potStyle === 'none') return 0
  const potMat = pool.pot(potStyle)
  const soilMat = pool.make({ color: '#3b2b20', roughness: 0.96 })

  if (potStyle === 'concrete-trough' || potStyle === 'cedar-box') {
    const box = new Mesh(new BoxGeometry(radius * 2.4, height, radius * 1.1), potMat)
    box.position.set(0, height / 2, 0)
    box.castShadow = true
    box.receiveShadow = true
    parent.add(box)
    const soil = new Mesh(new BoxGeometry(radius * 2.22, 0.04, radius * 0.94), soilMat)
    soil.position.set(0, height - 0.025, 0)
    parent.add(soil)
    return height - 0.02
  }

  const pot = new Mesh(new CylinderGeometry(radius, radius * 0.76, height, 18), potMat)
  pot.position.set(0, height / 2, 0)
  pot.castShadow = true
  pot.receiveShadow = true
  parent.add(pot)

  const rim = new Mesh(new CylinderGeometry(radius * 1.06, radius * 1.02, height * 0.14, 18), potMat)
  rim.position.set(0, height - height * 0.07, 0)
  parent.add(rim)

  const soil = new Mesh(new CylinderGeometry(radius * 0.92, radius * 0.92, 0.03, 16), soilMat)
  soil.position.set(0, height - 0.02, 0)
  parent.add(soil)

  return height - 0.02
}

export function buildPlantCad(params: PlantCadParams): Group {
  const safeHeightM = Number.isFinite(params.heightM) ? Math.min(45, Math.max(0.2, params.heightM)) : 1.2
  const safeCanopyRadiusM = Number.isFinite(params.canopyRadiusM)
    ? Math.min(15, Math.max(0.12, params.canopyRadiusM))
    : 0.5
  const safeSeed = typeof params.seed === 'number' && Number.isFinite(params.seed) ? Math.trunc(params.seed) : 42
  const g = buildPlantCadInternal({
    ...params,
    heightM: safeHeightM,
    canopyRadiusM: safeCanopyRadiusM,
    seed: safeSeed,
  })
  // Ground organic foliage/blades cleanly on y = 0 so no bush/grass lobe sinks beneath the floor plane
  const box = new Box3().setFromObject(g)
  if (!box.isEmpty() && Number.isFinite(box.min.y) && box.min.y < 0) {
    const lift = -box.min.y
    for (const child of g.children) {
      child.position.y += lift
    }
  }
  return g
}

function buildPlantCadInternal(params: PlantCadParams): Group {
  const pool = createFurnishingsMaterialPool()
  const rand = mulberry32(params.seed ?? 42)
  const season: PlantSeason = params.season ?? 'summer'
  const rawScale = PLANT_MATURITY_SCALE[params.maturity ?? 'mature']
  const scale = typeof rawScale === 'number' && Number.isFinite(rawScale) ? rawScale : 1.0
  const h = Math.min(45, Math.max(0.25, params.heightM * scale))
  const r = Math.min(20, Math.max(0.15, params.canopyRadiusM * scale))
  const potStyle: PotStyle = params.potStyle ?? 'none'

  const g = new Group()
  g.name = `plant:${params.kind}`

  const addBlob = (
    x: number,
    y: number,
    z: number,
    rad: number,
    mat: MeshStandardMaterial,
    sx = 1,
    sy = 1,
    sz = 1,
    detail = 1,
  ) => {
    const m = new Mesh(new IcosahedronGeometry(Math.max(0.04, rad), detail), mat)
    m.position.set(x, y, z)
    m.scale.set(sx, sy, sz)
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }

  switch (params.kind) {
    // =====================================================================
    // DECIDUOUS & ORNAMENTAL TREES
    // =====================================================================
    case 'tree-oak-deciduous':
    case 'tree-maple-japanese':
    case 'tree-olive-ornamental': {
      const potBaseY = buildPlanterPot(g, potStyle, Math.min(0.36, r * 0.32), Math.min(0.46, h * 0.18), pool)
      const availH = Math.max(0.5, h - potBaseY)
      const barkMat = pool.bark(params.kind === 'tree-olive-ornamental' ? '#7c7368' : '#5a4332')
      const isTallSpecimen = availH >= 6.0

      if (isTallSpecimen) {
        // True-to-scale 20-130ft hardwood/specimen allometry: realistic DBH trunk taper, root flare,
        // scaffold boughs + secondary upper limbs, and multi-tier organic canopy clusters.
        const trunkRatio = params.kind === 'tree-maple-japanese' ? 0.36 : 0.43
        const trunkH = availH * trunkRatio
        const baseDbhRadius =
          params.kind === 'tree-oak-deciduous'
            ? Math.min(0.72, Math.max(0.14, availH * 0.022 + r * 0.032))
            : Math.min(0.48, Math.max(0.11, availH * 0.017 + r * 0.025))

        // Buttress root flare collar + tapered primary bole
        const flareH = Math.min(1.1, trunkH * 0.22)
        const flare = new Mesh(new CylinderGeometry(baseDbhRadius * 0.96, baseDbhRadius * 1.38, flareH, 12), barkMat)
        flare.position.set(0, potBaseY + flareH / 2, 0)
        flare.castShadow = true
        flare.receiveShadow = true
        g.add(flare)

        const upperTrunkH = trunkH - flareH * 0.85
        const trunk = new Mesh(new CylinderGeometry(baseDbhRadius * 0.56, baseDbhRadius * 0.96, upperTrunkH, 12), barkMat)
        trunk.position.set(0, potBaseY + flareH * 0.85 + upperTrunkH / 2, 0)
        trunk.castShadow = true
        trunk.receiveShadow = true
        g.add(trunk)

        // Central leader extension into mid-crown
        const leaderH = availH * 0.26
        const leader = new Mesh(new CylinderGeometry(baseDbhRadius * 0.22, baseDbhRadius * 0.54, leaderH, 9), barkMat)
        leader.position.set(0, potBaseY + trunkH * 0.92 + leaderH / 2, 0)
        leader.rotation.z = (rand() - 0.5) * 0.12
        leader.castShadow = true
        g.add(leader)

        const branchCount = availH >= 15 ? 8 : 7
        const lowerScaffoldTips: Array<[number, number, number]> = []
        const upperLimbTips: Array<[number, number, number]> = []

        // Lower / mid scaffold limbs reaching toward canopy perimeter `r`
        for (let i = 0; i < branchCount; i++) {
          const angle = (i / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.36
          const targetHorizReach = r * (0.58 + rand() * 0.22)
          const targetVertRise = availH * (0.18 + rand() * 0.14)
          const bLen = Math.hypot(targetHorizReach, targetVertRise)
          const tilt = Math.atan2(targetHorizReach, targetVertRise)
          const startY = potBaseY + trunkH * (0.74 + (i % 3) * 0.09 + rand() * 0.08)

          const bMesh = new Mesh(new CylinderGeometry(baseDbhRadius * 0.18, baseDbhRadius * 0.42, bLen, 8), barkMat)
          const dx = Math.sin(tilt) * Math.cos(angle) * (bLen * 0.5)
          const dy = Math.cos(tilt) * (bLen * 0.5)
          const dz = Math.sin(tilt) * Math.sin(angle) * (bLen * 0.5)
          bMesh.position.set(dx, startY + dy, dz)
          bMesh.rotation.order = 'YXZ'
          bMesh.rotation.y = -angle + Math.PI / 2
          bMesh.rotation.x = tilt
          bMesh.castShadow = true
          g.add(bMesh)
          lowerScaffoldTips.push([dx * 1.92, startY + dy * 1.92, dz * 1.92])
        }

        // Upper ascending crown limbs
        const upperCount = 5
        for (let u = 0; u < upperCount; u++) {
          const angle = (u / upperCount) * Math.PI * 2 + 0.38 + (rand() - 0.5) * 0.3
          const targetHoriz = r * (0.32 + rand() * 0.18)
          const targetVert = availH * (0.22 + rand() * 0.1)
          const uLen = Math.hypot(targetHoriz, targetVert)
          const tilt = Math.atan2(targetHoriz, targetVert)
          const startY = potBaseY + trunkH + leaderH * (0.45 + rand() * 0.35)

          const uMesh = new Mesh(new CylinderGeometry(baseDbhRadius * 0.12, baseDbhRadius * 0.26, uLen, 7), barkMat)
          const dx = Math.sin(tilt) * Math.cos(angle) * (uLen * 0.5)
          const dy = Math.cos(tilt) * (uLen * 0.5)
          const dz = Math.sin(tilt) * Math.sin(angle) * (uLen * 0.5)
          uMesh.position.set(dx, startY + dy, dz)
          uMesh.rotation.order = 'YXZ'
          uMesh.rotation.y = -angle + Math.PI / 2
          uMesh.rotation.x = tilt
          uMesh.castShadow = true
          g.add(uMesh)
          upperLimbTips.push([dx * 1.88, startY + dy * 1.88, dz * 1.88])
        }

        const palette =
          params.kind === 'tree-olive-ornamental'
            ? ['#7d9478', '#8ea688', '#687d63']
            : resolveDeciduousPalette(params.kind, season)

        if (palette.length > 0) {
          const mats = palette.map((hex) => pool.foliage(hex))
          const crownSpanH = availH - trunkH * 0.78
          const blobDetail = availH >= 14 ? 2 : 1

          // 1. Mid-crown core volume
          addBlob(
            0,
            potBaseY + trunkH * 0.85 + crownSpanH * 0.46,
            0,
            Math.min(r * 0.56, crownSpanH * 0.44),
            mats[0]!,
            1.14,
            0.84,
            1.14,
            blobDetail,
          )

          // 2. Lower/outer scaffold foliage lobes framing true canopyRadiusM `r`
          for (let i = 0; i < lowerScaffoldTips.length; i++) {
            const [tx, ty, tz] = lowerScaffoldTips[i]!
            const lobeR = Math.min(r * (0.36 + rand() * 0.1), crownSpanH * 0.34)
            const clampedY = Math.min(potBaseY + availH - lobeR * 0.78, Math.max(potBaseY + trunkH * 0.72, ty))
            addBlob(tx * 0.94, clampedY, tz * 0.94, lobeR, mats[i % mats.length]!, 1.18, 0.76, 1.18, 1)
          }

          // 3. Upper shoulder crown clusters
          for (let u = 0; u < upperLimbTips.length; u++) {
            const [ux, uy, uz] = upperLimbTips[u]!
            const lobeR = Math.min(r * (0.34 + rand() * 0.1), crownSpanH * 0.32)
            const clampedY = Math.min(potBaseY + availH - lobeR * 0.82, uy)
            addBlob(ux * 0.92, clampedY, uz * 0.92, lobeR, mats[(u + 1) % mats.length]!, 1.12, 0.82, 1.12, 1)
          }

          // 4. Naturalistic apical crown dome peaking near `potBaseY + availH`
          const apexR = Math.min(r * 0.4, crownSpanH * 0.28)
          addBlob(
            (rand() - 0.5) * r * 0.1,
            potBaseY + availH - apexR * 0.76,
            (rand() - 0.5) * r * 0.1,
            apexR,
            mats[1 % mats.length]!,
            1.12,
            0.82,
            1.12,
            blobDetail,
          )
        }
        return g
      }

      // Standard small/ornamental tree (< 6m)
      const trunkH = availH * (params.kind === 'tree-maple-japanese' ? 0.42 : 0.48)
      const trunkR = Math.max(0.04, r * (params.kind === 'tree-oak-deciduous' ? 0.12 : 0.09))
      const trunk = new Mesh(new CylinderGeometry(trunkR * 0.65, trunkR * 1.18, trunkH, 10), barkMat)
      trunk.position.set(0, potBaseY + trunkH / 2, 0)
      trunk.castShadow = true
      trunk.receiveShadow = true
      g.add(trunk)

      const branchCount = params.kind === 'tree-oak-deciduous' ? 6 : 5
      const branchTips: Array<[number, number, number]> = []
      for (let i = 0; i < branchCount; i++) {
        const angle = (i / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.45
        const tilt = 0.45 + rand() * 0.35
        const bLen = availH * (0.34 + rand() * 0.12)
        const bMesh = new Mesh(new CylinderGeometry(trunkR * 0.25, trunkR * 0.52, bLen, 7), barkMat)
        const startY = potBaseY + trunkH * (0.76 + rand() * 0.2)
        const dx = Math.sin(tilt) * Math.cos(angle) * (bLen * 0.5)
        const dy = Math.cos(tilt) * (bLen * 0.5)
        const dz = Math.sin(tilt) * Math.sin(angle) * (bLen * 0.5)
        bMesh.position.set(dx, startY + dy, dz)
        bMesh.rotation.order = 'YXZ'
        bMesh.rotation.y = -angle + Math.PI / 2
        bMesh.rotation.x = tilt
        bMesh.castShadow = true
        g.add(bMesh)
        branchTips.push([dx * 1.9, startY + dy * 1.9, dz * 1.9])
      }

      const palette =
        params.kind === 'tree-olive-ornamental'
          ? ['#7d9478', '#8ea688', '#687d63']
          : resolveDeciduousPalette(params.kind, season)

      if (palette.length > 0) {
        const mats = palette.map((hex) => pool.foliage(hex))
        addBlob(0, potBaseY + availH * 0.78, 0, r * 0.62, mats[0]!, 1.12, 0.78, 1.12)
        for (let i = 0; i < branchTips.length; i++) {
          const [tx, ty, tz] = branchTips[i]!
          const m = mats[i % mats.length]!
          addBlob(tx, Math.min(potBaseY + availH * 0.88, ty + r * 0.14), tz, r * (0.44 + rand() * 0.16), m, 1.15, 0.76, 1.15)
        }
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + 0.35
          addBlob(
            Math.cos(a) * r * 0.42,
            potBaseY + availH * (0.72 + rand() * 0.16),
            Math.sin(a) * r * 0.42,
            r * 0.36,
            mats[(k + 1) % mats.length]!,
            1.1,
            0.72,
            1.1,
          )
        }
      }
      return g
    }

    // =====================================================================
    // EVERGREEN CONIFERS (PINE / CYPRESS)
    // =====================================================================
    case 'tree-pine-evergreen': {
      const barkMat = pool.bark('#4f3829')
      const isTallConifer = h >= 6.0
      const trunkBaseR = isTallConifer
        ? Math.min(0.55, Math.max(0.12, h * 0.016 + r * 0.025))
        : Math.max(0.05, r * 0.13)
      const trunkTopR = trunkBaseR * (isTallConifer ? 0.24 : 0.38)
      const trunkH = h * (isTallConifer ? 0.82 : 0.45)

      const trunk = new Mesh(new CylinderGeometry(trunkTopR, trunkBaseR, trunkH, 10), barkMat)
      trunk.position.set(0, trunkH * 0.5, 0)
      trunk.castShadow = true
      trunk.receiveShadow = true
      g.add(trunk)

      const tiers = isTallConifer ? Math.min(11, Math.max(7, Math.round(h / 2.6))) : 5
      const colors = season === 'winter' ? ['#29533f', '#356650', '#4f7c6b'] : ['#1f4d2e', '#28603a', '#317246']
      const mats = colors.map((c) => pool.foliage(c, 0.84))
      const crownStartFrac = isTallConifer ? 0.26 : 0.28

      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1)
        // Naturalistic parabolic conifer profile: full lower skirt tapering cleanly to spire tip
        const profile = isTallConifer ? Math.pow(1 - t * 0.84, 0.88) : 1.0 - t * 0.68
        const coneR = r * profile * (0.94 + rand() * 0.1)
        const coneH = isTallConifer
          ? (h * (1 - crownStartFrac) * 1.48) / tiers
          : h * (0.34 - t * 0.04)
        const coneY = isTallConifer
          ? h * crownStartFrac + t * (h * (1 - crownStartFrac) - coneH * 0.5) + coneH * 0.35
          : h * (0.28 + t * 0.57)

        const cone = new Mesh(new ConeGeometry(Math.max(0.12, coneR), coneH, isTallConifer ? 12 : 10), mats[i % mats.length]!)
        const jitterOff = isTallConifer ? (1 - t) * r * 0.04 : 0
        cone.position.set((rand() - 0.5) * jitterOff, Math.min(h - coneH * 0.48, coneY), (rand() - 0.5) * jitterOff)
        cone.rotation.y = i * 0.62 + rand() * 0.25
        cone.castShadow = true
        cone.receiveShadow = true
        g.add(cone)
      }
      return g
    }

    case 'tree-cypress-columnar': {
      const barkMat = pool.bark('#513b2c')
      const isTallCypress = h >= 6.0
      const baseR = isTallCypress ? Math.min(0.28, Math.max(0.08, h * 0.012)) : 0.08
      const trunk = new Mesh(new CylinderGeometry(baseR * 0.6, baseR, h * 0.24, 8), barkMat)
      trunk.position.set(0, h * 0.12, 0)
      trunk.castShadow = true
      g.add(trunk)

      const mat1 = pool.foliage('#234c31', 0.82)
      const mat2 = pool.foliage('#2c5e3d', 0.82)
      const segments = isTallCypress ? Math.min(12, Math.max(8, Math.round(h / 1.8))) : 6
      for (let i = 0; i < segments; i++) {
        const t = i / (segments - 1)
        // Classical flame-columnar silhouette: swells slightly above base, tapers to fine spire
        const envelope = isTallCypress ? Math.sin(Math.min(1, t * 0.88 + 0.18) * Math.PI) * 0.72 + (1 - t) * 0.36 : 0.85 - t * 0.58
        const segR = Math.max(0.1, r * Math.min(1.0, envelope))
        const segY = h * (0.16 + t * 0.78)
        const sy = isTallCypress ? Math.max(1.5, (h / segments) / Math.max(0.15, segR * 0.85)) : 1.9
        addBlob(0, segY, 0, segR, i % 2 === 0 ? mat1 : mat2, 1, Math.min(2.6, sy), 1)
      }
      return g
    }

    // =====================================================================
    // PALM TREE
    // =====================================================================
    case 'tree-palm-fan': {
      const barkMat = pool.bark('#7a624a')
      const segs = h >= 10 ? Math.min(14, Math.round(h / 1.4)) : 7
      let curX = 0
      let curY = 0
      const baseSegR = Math.min(0.32, Math.max(0.16, h * 0.015))
      for (let i = 0; i < segs; i++) {
        const segH = (h * 0.82) / segs
        const t = i / Math.max(1, segs - 1)
        const segR = Math.max(0.08, baseSegR * (1 - t * 0.42))
        const seg = new Mesh(new CylinderGeometry(segR * 0.95, segR * 1.05, segH, 10), barkMat)
        const lean = t * 0.22
        const dx = Math.sin(lean) * segH
        const dy = Math.cos(lean) * segH
        seg.position.set(curX + dx * 0.5, curY + dy * 0.5, 0)
        seg.rotation.z = -lean
        seg.castShadow = true
        g.add(seg)
        curX += dx * 0.96
        curY += dy * 0.96
      }
      const frondMat = pool.foliage('#3c7a38', 0.7)
      const frondCount = h >= 10 ? 14 : 10
      for (let i = 0; i < frondCount; i++) {
        const a = (i / frondCount) * Math.PI * 2
        const fLen = r * (0.88 + rand() * 0.22)
        const frond = new Mesh(new BoxGeometry(Math.max(0.18, r * 0.1), 0.035, fLen), frondMat)
        frond.position.set(curX + Math.sin(a) * fLen * 0.46, curY + 0.08, Math.cos(a) * fLen * 0.46)
        frond.rotation.order = 'YXZ'
        frond.rotation.y = a
        frond.rotation.x = 0.38 + (i % 3) * 0.16
        frond.castShadow = true
        g.add(frond)
      }
      return g
    }

    // =====================================================================
    // BUSHES, HEDGES, HYDRANGEAS & ORNAMENTAL GRASS
    // =====================================================================
    case 'bush-boxwood-round': {
      const potBaseY = buildPlanterPot(g, potStyle, r * 0.62, Math.min(0.35, h * 0.38), pool)
      const availH = h - potBaseY
      const mats = [pool.foliage('#2f6a34'), pool.foliage('#3b7d40'), pool.foliage('#26582a')]
      addBlob(0, potBaseY + availH * 0.48, 0, r * 0.78, mats[0]!, 1.05, availH / (r * 1.6), 1.05)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        addBlob(
          Math.cos(a) * r * 0.45,
          potBaseY + availH * (0.38 + rand() * 0.22),
          Math.sin(a) * r * 0.45,
          r * 0.44,
          mats[i % mats.length]!,
        )
      }
      return g
    }

    case 'bush-hedge-row': {
      const lengthM = Math.max(1.2, r * 2)
      const depthM = Math.min(0.85, Math.max(0.45, r * 0.62))
      const baseMat = pool.foliage('#285b2e', 0.85)
      const tuftMat = pool.foliage('#36723d', 0.82)
      const core = new Mesh(new BoxGeometry(lengthM, h * 0.88, depthM), baseMat)
      core.position.set(0, h * 0.44, 0)
      core.castShadow = true
      core.receiveShadow = true
      g.add(core)
      const puffs = Math.max(4, Math.round(lengthM / 0.42))
      for (let i = 0; i < puffs; i++) {
        const px = -lengthM / 2 + ((i + 0.5) * lengthM) / puffs
        addBlob(px, h * 0.86, (rand() - 0.5) * 0.14, depthM * 0.46, tuftMat, 1.15, 0.65, 0.95)
      }
      return g
    }

    case 'bush-flowering-hydrangea': {
      const leafMat = pool.foliage(season === 'autumn' ? '#7a6f35' : '#356d38')
      const bloomColors = season === 'winter' ? ['#9c8d7a'] : ['#818cf8', '#a78bfa', '#c084fc', '#e0e7ff']
      const bloomMats = bloomColors.map((c) => pool.foliage(c, 0.72))
      addBlob(0, h * 0.42, 0, r * 0.76, leafMat, 1.1, 0.82, 1.1)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        addBlob(Math.cos(a) * r * 0.46, h * 0.36, Math.sin(a) * r * 0.46, r * 0.42, leafMat)
      }
      // Hydrangea flower domes
      for (let f = 0; f < 9; f++) {
        const a = (f / 9) * Math.PI * 2 + rand() * 0.4
        const dist = f === 0 ? 0 : r * (0.35 + rand() * 0.32)
        const fy = h * (f === 0 ? 0.82 : 0.56 + rand() * 0.24)
        const bloom = new Mesh(new DodecahedronGeometry(r * 0.19, 1), bloomMats[f % bloomMats.length]!)
        bloom.position.set(Math.cos(a) * dist, fy, Math.sin(a) * dist)
        bloom.castShadow = true
        g.add(bloom)
      }
      return g
    }

    case 'plant-ornamental-grass': {
      const bladeColor = season === 'autumn' || season === 'winter' ? '#b89f6d' : '#5d8a3c'
      const bladeMat = pool.foliage(bladeColor, 0.78)
      const plumeMat = pool.foliage('#dfd3b8', 0.88)
      const blades = 18
      for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2 + rand() * 0.2
        const bH = h * (0.72 + rand() * 0.32)
        const blade = new Mesh(new ConeGeometry(0.032, bH, 4), bladeMat)
        const lean = 0.28 + rand() * 0.4
        blade.position.set(Math.cos(a) * Math.sin(lean) * bH * 0.38, bH * 0.44, Math.sin(a) * Math.sin(lean) * bH * 0.38)
        blade.rotation.order = 'YXZ'
        blade.rotation.y = -a + Math.PI / 2
        blade.rotation.x = lean
        blade.castShadow = true
        g.add(blade)
        if (i % 3 === 0) {
          const plume = new Mesh(new SphereGeometry(0.055, 7, 6), plumeMat)
          plume.scale.set(0.65, 2.2, 0.65)
          plume.position.set(Math.cos(a) * Math.sin(lean) * bH * 0.72, bH * 0.86, Math.sin(a) * Math.sin(lean) * bH * 0.72)
          g.add(plume)
        }
      }
      return g
    }

    // =====================================================================
    // INDOOR POTTED PLANTS & RAISED PLANTERS
    // =====================================================================
    case 'plant-fiddle-leaf-fig': {
      const potH = h * 0.24
      const potR = Math.min(0.22, r * 0.56)
      const baseY = buildPlanterPot(g, potStyle === 'none' ? 'woven-basket' : potStyle, potR, potH, pool)
      const stemMat = pool.bark('#5c4634')
      const leafMat = pool.foliage('#2b6a30', 0.48)
      const availH = h - baseY
      const stem = new Mesh(new CylinderGeometry(0.014, 0.024, availH * 0.78, 8), stemMat)
      stem.position.set(0, baseY + availH * 0.39, 0)
      g.add(stem)
      for (let i = 0; i < 14; i++) {
        const t = i / 13
        const a = i * 2.399 // golden angle phyllotaxis
        const ly = baseY + availH * (0.34 + t * 0.6)
        const radOff = 0.08 + (1 - t * 0.4) * r * 0.48
        const leaf = new Mesh(new SphereGeometry(0.11, 8, 6), leafMat)
        leaf.scale.set(0.95, 0.14, 1.45)
        leaf.position.set(Math.cos(a) * radOff, ly, Math.sin(a) * radOff)
        leaf.rotation.order = 'YXZ'
        leaf.rotation.y = -a + Math.PI / 2
        leaf.rotation.x = 0.45 - t * 0.25
        leaf.castShadow = true
        g.add(leaf)
      }
      return g
    }

    case 'plant-monstera-potted':
    case 'plant-fern-hanging': {
      const potH = h * 0.32
      const potR = Math.min(0.2, r * 0.56)
      const baseY = buildPlanterPot(
        g,
        potStyle === 'none' ? (params.kind === 'plant-fern-hanging' ? 'terracotta' : 'ceramic-white') : potStyle,
        potR,
        potH,
        pool,
      )
      const availH = h - baseY
      const leafMat = pool.foliage(params.kind === 'plant-fern-hanging' ? '#2e7d32' : '#246632', 0.52)
      const count = params.kind === 'plant-fern-hanging' ? 16 : 9
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.2
        const dist = r * (0.42 + rand() * 0.42)
        const ly = baseY + availH * (0.42 + rand() * 0.48)
        const stem = new Mesh(new CylinderGeometry(0.008, 0.012, ly - baseY, 6), leafMat)
        stem.position.set(Math.cos(a) * dist * 0.4, baseY + (ly - baseY) / 2, Math.sin(a) * dist * 0.4)
        stem.rotation.order = 'YXZ'
        stem.rotation.y = -a + Math.PI / 2
        stem.rotation.x = 0.38
        g.add(stem)

        const blade = new Mesh(new SphereGeometry(params.kind === 'plant-fern-hanging' ? 0.09 : 0.14, 8, 6), leafMat)
        blade.scale.set(params.kind === 'plant-fern-hanging' ? 0.45 : 1.05, 0.12, params.kind === 'plant-fern-hanging' ? 2.1 : 1.35)
        blade.position.set(Math.cos(a) * dist * 0.8, ly, Math.sin(a) * dist * 0.8)
        blade.rotation.order = 'YXZ'
        blade.rotation.y = -a + Math.PI / 2
        blade.rotation.x = params.kind === 'plant-fern-hanging' ? 0.75 : 0.35
        blade.castShadow = true
        g.add(blade)
      }
      return g
    }

    case 'plant-snake-planter': {
      const potH = h * 0.36
      const potR = Math.min(0.18, r * 0.78)
      const baseY = buildPlanterPot(g, potStyle === 'none' ? 'ceramic-charcoal' : potStyle, potR, potH, pool)
      const availH = h - baseY
      const bladeMat1 = pool.foliage('#2f6f3e', 0.42)
      const bladeMat2 = pool.foliage('#528c4e', 0.42)
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + rand() * 0.3
        const rad = potR * (0.15 + rand() * 0.48)
        const bh = availH * (0.65 + rand() * 0.38)
        const sword = new Mesh(new ConeGeometry(0.042, bh, 4), i % 2 === 0 ? bladeMat1 : bladeMat2)
        sword.scale.set(1, 1, 0.22)
        sword.position.set(Math.cos(a) * rad, baseY + bh / 2, Math.sin(a) * rad)
        sword.rotation.y = a
        sword.rotation.x = (rand() - 0.5) * 0.14
        sword.castShadow = true
        g.add(sword)
      }
      return g
    }

    case 'plant-succulent-trough': {
      const potH = h * 0.62
      const baseY = buildPlanterPot(g, potStyle === 'none' ? 'concrete-trough' : potStyle, r * 0.8, potH, pool)
      const agaveMat = pool.foliage('#5f8c7a', 0.58)
      const succMat = pool.foliage('#7ba068', 0.62)
      for (const cx of [-r * 0.65, 0, r * 0.65]) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2
          const leaf = new Mesh(new ConeGeometry(0.036, 0.24, 5), cx === 0 ? agaveMat : succMat)
          leaf.position.set(cx + Math.cos(a) * 0.08, baseY + 0.1, Math.sin(a) * 0.08)
          leaf.rotation.order = 'YXZ'
          leaf.rotation.y = -a + Math.PI / 2
          leaf.rotation.x = 0.65
          leaf.castShadow = true
          g.add(leaf)
        }
      }
      return g
    }

    default: {
      const mat = pool.foliage('#357a3c')
      addBlob(0, h * 0.5, 0, r * 0.7, mat)
      return g
    }
  }
}

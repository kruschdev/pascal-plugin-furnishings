/**
 * Clean-Room MIT Procedural 3D CAD Builders for Furniture, Soft Goods, Architectural Lighting, HVAC Grates & Outdoor Patio (57 items).
 *
 * All geometry is emitted in local space grounded cleanly at `y = 0` (no double-applied world
 * transforms) using fresh per-build PBR material pools. Zero React or `@pascal-app/*` imports.
 */

import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  type MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { FABRIC_FINISH_HEX, type FabricFinish, type MetalFinish, type WoodFinish } from '../furnishings/types'
import { createFurnishingsMaterialPool } from './materials'

export type FurnitureCadParams = {
  readonly kind: string
  readonly widthM: number
  readonly depthM: number
  readonly heightM: number
  readonly woodFinish?: WoodFinish
  readonly fabricFinish?: FabricFinish
  readonly metalFinish?: MetalFinish
}

function addBox(
  parent: Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: MeshStandardMaterial,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): Mesh {
  const m = new Mesh(new BoxGeometry(Math.max(0.005, w), Math.max(0.005, h), Math.max(0.005, d)), mat)
  m.position.set(x, y, z)
  if (rotX) m.rotation.x = rotX
  if (rotY) m.rotation.y = rotY
  if (rotZ) m.rotation.z = rotZ
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function addCyl(
  parent: Group,
  rTop: number,
  rBot: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: MeshStandardMaterial,
  seg = 16,
  rotX = 0,
  rotZ = 0,
): Mesh {
  const m = new Mesh(new CylinderGeometry(Math.max(0.003, rTop), Math.max(0.003, rBot), Math.max(0.005, h), seg), mat)
  m.position.set(x, y, z)
  if (rotX) m.rotation.x = rotX
  if (rotZ) m.rotation.z = rotZ
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function addFourLegs(
  parent: Group,
  w: number,
  d: number,
  legH: number,
  legR: number,
  insetX: number,
  insetZ: number,
  mat: MeshStandardMaterial,
  cylindrical = true,
  offsetZ = 0,
) {
  const lx = Math.max(0.05, w / 2 - insetX)
  const lz = Math.max(0.05, d / 2 - insetZ)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      if (cylindrical) {
        addCyl(parent, legR, legR * 0.78, legH, sx * lx, legH / 2, sz * lz + offsetZ, mat, 10)
      } else {
        addBox(parent, legR * 2, legH, legR * 2, sx * lx, legH / 2, sz * lz + offsetZ, mat)
      }
    }
  }
}

export function buildFurnitureCad(params: FurnitureCadParams): Group {
  const clampDim = (v: number, fallback: number, min: number, max: number): number =>
    Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
  const w = clampDim(params.widthM, 0.8, 0.15, 20)
  const d = clampDim(params.depthM, 0.8, 0.04, 20)
  const h = clampDim(params.heightM, 0.8, 0.015, 10)

  const pool = createFurnishingsMaterialPool()
  // Lazy per-build getters so unused DataTextures / PBR materials are never allocated or leaked.
  const mats = {
    get wood() { return pool.wood(params.woodFinish) },
    get fabric() { return pool.fabric(params.fabricFinish) },
    get metal() { return pool.metal(params.metalFinish) },
    get accentFabric() { return pool.make({ color: '#e5dfd3', roughness: 0.86, pattern: 'fabric-weave' }) },
    get darkBase() { return pool.make({ color: '#24272c', roughness: 0.72, metalness: 0.15 }) },
  }

  const g = new Group()
  g.name = `furnishing:${params.kind}`

  switch (params.kind) {
    // =====================================================================
    // SEATING (12)
    // =====================================================================
    case 'sofa-3seat':
    case 'loveseat': {
      const seats = params.kind === 'sofa-3seat' ? 3 : 2
      const legH = 0.14
      const baseH = 0.14
      const seatH = 0.17
      const armW = 0.16
      const backD = 0.18
      addFourLegs(g, w, d, legH, 0.028, 0.1, 0.1, mats.wood)
      addBox(g, w, baseH, d, 0, legH + baseH / 2, 0, mats.fabric)
      // Armrests
      const armH = h * 0.48
      addBox(g, armW, armH, d, -w / 2 + armW / 2, legH + baseH + armH / 2 - 0.02, 0, mats.fabric)
      addBox(g, armW, armH, d, w / 2 - armW / 2, legH + baseH + armH / 2 - 0.02, 0, mats.fabric)
      // Back frame
      const backH = h - legH - baseH
      addBox(g, w - armW * 0.4, backH, backD, 0, legH + baseH + backH / 2, -d / 2 + backD / 2, mats.fabric)
      // Individual seat & back cushions
      const innerW = w - armW * 2 - 0.04
      const cushionW = innerW / seats - 0.02
      for (let i = 0; i < seats; i++) {
        const cx = -innerW / 2 + (i + 0.5) * (innerW / seats)
        addBox(g, cushionW, seatH, d - backD - 0.04, cx, legH + baseH + seatH / 2, backD / 2, mats.fabric)
        addBox(
          g,
          cushionW,
          backH * 0.72,
          0.16,
          cx,
          legH + baseH + seatH + backH * 0.34,
          -d / 2 + backD + 0.08,
          mats.fabric,
          -0.12,
        )
      }
      // Throw pillows
      addBox(g, 0.34, 0.34, 0.11, -innerW / 2 + 0.2, legH + baseH + seatH + 0.16, -d / 2 + backD + 0.22, mats.accentFabric, -0.2, 0.35)
      addBox(g, 0.34, 0.34, 0.11, innerW / 2 - 0.2, legH + baseH + seatH + 0.16, -d / 2 + backD + 0.22, mats.accentFabric, -0.2, -0.35)
      return g
    }

    case 'sofa-sectional-l': {
      const legH = 0.12
      const baseH = 0.15
      const seatH = 0.17
      const mainD = Math.min(0.95, d * 0.5)
      const chaiseW = Math.min(1.05, w * 0.36)
      // Main sofa span along back (-Z)
      const mainZ = -d / 2 + mainD / 2
      addBox(g, w, baseH, mainD, 0, legH + baseH / 2, mainZ, mats.fabric)
      addBox(g, w, h - legH - baseH, 0.18, 0, legH + baseH + (h - legH - baseH) / 2, -d / 2 + 0.09, mats.fabric)
      addBox(g, 0.16, 0.42, mainD, -w / 2 + 0.08, legH + baseH + 0.2, mainZ, mats.fabric)
      addBox(g, 0.16, 0.42, d, w / 2 - 0.08, legH + baseH + 0.2, 0, mats.fabric)
      // Chaise extension on +X side
      const chaiseX = w / 2 - chaiseW / 2
      const chaiseExtD = d - mainD
      addBox(g, chaiseW, baseH, chaiseExtD, chaiseX, legH + baseH / 2, d / 2 - chaiseExtD / 2, mats.fabric)
      addBox(g, chaiseW - 0.18, seatH, d - 0.22, chaiseX - 0.06, legH + baseH + seatH / 2, 0.08, mats.fabric)
      // Seat cushions along main span
      const mainSpanW = w - chaiseW - 0.18
      for (let i = 0; i < 2; i++) {
        const cx = -w / 2 + 0.18 + (i + 0.5) * (mainSpanW / 2)
        addBox(g, mainSpanW / 2 - 0.03, seatH, mainD - 0.22, cx, legH + baseH + seatH / 2, mainZ + 0.08, mats.fabric)
        addBox(g, mainSpanW / 2 - 0.04, 0.42, 0.16, cx, legH + baseH + seatH + 0.2, -d / 2 + 0.25, mats.fabric, -0.14)
      }
      addBox(g, chaiseW - 0.24, 0.42, 0.16, chaiseX - 0.06, legH + baseH + seatH + 0.2, -d / 2 + 0.25, mats.fabric, -0.14)
      addFourLegs(g, w, mainD, legH, 0.025, 0.1, 0.1, mats.wood, true, mainZ)
      addCyl(g, 0.025, 0.02, legH, chaiseX - chaiseW / 2 + 0.1, legH / 2, d / 2 - 0.1, mats.wood, 8)
      addCyl(g, 0.025, 0.02, legH, chaiseX + chaiseW / 2 - 0.1, legH / 2, d / 2 - 0.1, mats.wood, 8)
      return g
    }

    case 'armchair-accent':
    case 'recliner': {
      const legH = params.kind === 'recliner' ? 0.06 : 0.2
      const seatY = legH + 0.22
      if (params.kind === 'armchair-accent') {
        addFourLegs(g, w, d, legH, 0.024, 0.09, 0.09, mats.wood)
      } else {
        addBox(g, w * 0.86, legH, d * 0.86, 0, legH / 2, 0, mats.darkBase)
      }
      addBox(g, w * 0.92, 0.22, d * 0.88, 0, legH + 0.11, 0, mats.fabric)
      addBox(g, 0.14, h * 0.42, d * 0.88, -w / 2 + 0.07, seatY + h * 0.14, 0, mats.fabric)
      addBox(g, 0.14, h * 0.42, d * 0.88, w / 2 - 0.07, seatY + h * 0.14, 0, mats.fabric)
      const backH = h - seatY
      addBox(g, w * 0.78, backH, 0.18, 0, seatY + backH / 2, -d / 2 + 0.14, mats.fabric, -0.16)
      if (params.kind === 'recliner') {
        addBox(g, w * 0.68, 0.18, 0.15, 0, h - 0.12, -d / 2 + 0.2, mats.fabric, -0.08)
        addBox(g, w * 0.72, 0.22, 0.09, 0, 0.18, d / 2 - 0.04, mats.fabric)
      }
      return g
    }

    case 'ottoman': {
      addFourLegs(g, w, d, 0.11, 0.022, 0.08, 0.08, mats.wood)
      addBox(g, w, h - 0.18, d, 0, 0.11 + (h - 0.18) / 2, 0, mats.fabric)
      addBox(g, w * 0.98, 0.08, d * 0.98, 0, h - 0.04, 0, mats.fabric)
      return g
    }

    case 'dining-chair': {
      const seatY = 0.45
      addFourLegs(g, w, d, seatY, 0.018, 0.04, 0.04, mats.wood)
      addBox(g, w, 0.04, d * 0.92, 0, seatY, 0, mats.wood)
      addBox(g, w * 0.9, 0.055, d * 0.84, 0, seatY + 0.045, 0.01, mats.fabric)
      // Back posts + curved backrest slat
      addCyl(g, 0.016, 0.018, h - seatY, -w / 2 + 0.04, seatY + (h - seatY) / 2, -d / 2 + 0.04, mats.wood, 8, -0.08)
      addCyl(g, 0.016, 0.018, h - seatY, w / 2 - 0.04, seatY + (h - seatY) / 2, -d / 2 + 0.04, mats.wood, 8, -0.08)
      addBox(g, w * 0.94, 0.16, 0.035, 0, h - 0.1, -d / 2 + 0.03, mats.wood, -0.1)
      return g
    }

    case 'bar-stool': {
      const seatY = h * 0.76
      addFourLegs(g, w, d, seatY, 0.015, 0.04, 0.04, mats.metal)
      // Footrest ring
      const ring = new Mesh(new TorusGeometry(w * 0.42, 0.012, 8, 20), mats.metal)
      ring.rotation.x = Math.PI / 2
      ring.position.set(0, 0.26, 0)
      g.add(ring)
      addCyl(g, w * 0.46, w * 0.44, 0.07, 0, seatY, 0, mats.fabric, 18)
      addBox(g, w * 0.82, h - seatY - 0.02, 0.04, 0, seatY + (h - seatY) / 2, -d * 0.4, mats.fabric, -0.12)
      return g
    }

    case 'office-ergonomic-chair': {
      // 5-star caster base
      addCyl(g, 0.028, 0.032, 0.34, 0, 0.24, 0, mats.metal, 12)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        const arm = new Mesh(new BoxGeometry(0.035, 0.028, 0.32), mats.metal)
        arm.position.set(Math.sin(a) * 0.16, 0.07, Math.cos(a) * 0.16)
        arm.rotation.y = a
        g.add(arm)
        addCyl(g, 0.026, 0.026, 0.028, Math.sin(a) * 0.3, 0.028, Math.cos(a) * 0.3, mats.darkBase, 10, 0, Math.PI / 2)
      }
      const seatY = 0.46
      addBox(g, w * 0.78, 0.07, d * 0.74, 0, seatY, 0.02, mats.fabric)
      // Armrests
      for (const sx of [-1, 1]) {
        addBox(g, 0.035, 0.2, 0.04, sx * (w * 0.42), seatY + 0.1, 0, mats.metal)
        addBox(g, 0.07, 0.03, 0.26, sx * (w * 0.42), seatY + 0.21, 0.02, mats.darkBase)
      }
      // Lumbar mesh backrest
      const backH = h - seatY - 0.04
      addBox(g, w * 0.72, backH, 0.055, 0, seatY + backH / 2 + 0.02, -d * 0.34, mats.fabric, -0.1)
      return g
    }

    case 'bench-entryway': {
      addFourLegs(g, w, d, h - 0.08, 0.022, 0.06, 0.05, mats.wood, false)
      addBox(g, w - 0.12, 0.025, d - 0.12, 0, 0.15, 0, mats.wood)
      addBox(g, w, 0.04, d, 0, h - 0.08, 0, mats.wood)
      addBox(g, w * 0.96, 0.065, d * 0.94, 0, h - 0.032, 0, mats.fabric)
      return g
    }

    case 'chaise-lounge': {
      addFourLegs(g, w, d, 0.18, 0.024, 0.08, 0.12, mats.wood)
      addBox(g, w, 0.18, d * 0.94, 0, 0.27, 0, mats.fabric)
      addBox(g, w * 0.96, 0.46, 0.18, 0, 0.56, -d / 2 + 0.16, mats.fabric, -0.35)
      addCyl(g, 0.08, 0.08, w * 0.85, 0, 0.43, -d / 2 + 0.34, mats.accentFabric, 12, 0, Math.PI / 2)
      return g
    }

    case 'beanbag-lounger': {
      const m = new Mesh(new SphereGeometry(w * 0.48, 20, 14), mats.fabric)
      m.scale.set(1, h / (w * 0.96), 1)
      m.position.set(0, h * 0.5, 0)
      m.castShadow = true
      m.receiveShadow = true
      g.add(m)
      return g
    }

    // =====================================================================
    // TABLES & DESKS (11)
    // =====================================================================
    case 'dining-table-rect':
    case 'conference-table': {
      const topT = 0.045
      addBox(g, w, topT, d, 0, h - topT / 2, 0, mats.wood)
      addBox(g, w - 0.24, 0.06, d - 0.24, 0, h - topT - 0.03, 0, mats.wood)
      addFourLegs(g, w, d, h - topT, 0.035, 0.14, 0.12, params.kind === 'conference-table' ? mats.metal : mats.wood, false)
      if (params.kind === 'conference-table') {
        addBox(g, w * 0.42, 0.01, 0.14, 0, h + 0.002, 0, mats.metal)
      }
      return g
    }

    case 'dining-table-round':
    case 'bistro-table': {
      const r = w / 2
      const topT = 0.04
      addCyl(g, r, r * 0.98, topT, 0, h - topT / 2, 0, mats.wood, 28)
      const colMat = params.kind === 'bistro-table' ? mats.metal : mats.wood
      addCyl(g, r * 0.14, r * 0.2, h - topT - 0.04, 0, (h - topT) / 2, 0, colMat, 18)
      addCyl(g, r * 0.42, r * 0.48, 0.045, 0, 0.0225, 0, colMat, 22)
      return g
    }

    case 'coffee-table': {
      const topT = 0.038
      addBox(g, w, topT, d, 0, h - topT / 2, 0, mats.wood)
      addBox(g, w - 0.16, 0.025, d - 0.14, 0, 0.14, 0, mats.wood)
      addFourLegs(g, w, d, h - topT, 0.024, 0.08, 0.08, mats.metal, false)
      return g
    }

    case 'side-end-table': {
      const r = w / 2
      addCyl(g, r, r, 0.032, 0, h - 0.016, 0, mats.wood, 22)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        addCyl(g, 0.016, 0.014, h - 0.03, Math.sin(a) * r * 0.68, (h - 0.03) / 2, Math.cos(a) * r * 0.68, mats.wood, 10)
      }
      return g
    }

    case 'console-table': {
      const topT = 0.035
      addBox(g, w, topT, d, 0, h - topT / 2, 0, mats.wood)
      addBox(g, w - 0.08, 0.12, d - 0.04, 0, h - topT - 0.06, 0, mats.wood)
      addBox(g, w - 0.12, 0.024, d - 0.08, 0, 0.18, 0, mats.wood)
      addFourLegs(g, w, d, h - topT, 0.02, 0.05, 0.04, mats.metal, false)
      // Drawer handles
      addBox(g, 0.12, 0.015, 0.025, -w * 0.24, h - topT - 0.06, d / 2, mats.metal)
      addBox(g, 0.12, 0.015, 0.025, w * 0.24, h - topT - 0.06, d / 2, mats.metal)
      return g
    }

    case 'standing-desk': {
      const topT = 0.036
      addBox(g, w, topT, d, 0, h - topT / 2, 0, mats.wood)
      // Dual motorized T-legs
      for (const sx of [-1, 1]) {
        const lx = sx * (w / 2 - 0.16)
        addBox(g, 0.07, h - topT - 0.03, 0.07, lx, (h - topT) / 2 + 0.01, 0, mats.metal)
        addBox(g, 0.08, 0.03, d * 0.86, lx, 0.015, 0, mats.metal)
      }
      addBox(g, w - 0.36, 0.04, 0.05, 0, h - topT - 0.04, -0.06, mats.metal)
      // Control keypad
      addBox(g, 0.1, 0.02, 0.045, w / 2 - 0.22, h - topT - 0.012, d / 2 - 0.02, mats.darkBase)
      return g
    }

    case 'executive-desk': {
      const topT = 0.042
      addBox(g, w, topT, d, 0, h - topT / 2, 0, mats.wood)
      // Right pedestal drawer unit
      const pedW = 0.46
      addBox(g, pedW, h - topT - 0.04, d - 0.08, w / 2 - pedW / 2 - 0.05, (h - topT) / 2, 0, mats.wood)
      for (let i = 0; i < 3; i++) {
        addBox(g, 0.12, 0.014, 0.022, w / 2 - pedW / 2 - 0.05, 0.16 + i * 0.21, d / 2 - 0.03, mats.metal)
      }
      // Left leg panel + modesty panel
      addBox(g, 0.055, h - topT, d - 0.08, -w / 2 + 0.08, (h - topT) / 2, 0, mats.wood)
      addBox(g, w - pedW - 0.16, h * 0.55, 0.03, -pedW / 2, h - topT - h * 0.275, -d / 2 + 0.08, mats.wood)
      return g
    }

    case 'l-shaped-desk': {
      const topT = 0.038
      const wingD = Math.min(0.72, d * 0.5)
      const returnW = Math.min(0.68, w * 0.42)
      addBox(g, w, topT, wingD, 0, h - topT / 2, -d / 2 + wingD / 2, mats.wood)
      addBox(g, returnW, topT, d - wingD, w / 2 - returnW / 2, h - topT / 2, d / 2 - (d - wingD) / 2, mats.wood)
      addBox(g, 0.05, h - topT, wingD - 0.08, -w / 2 + 0.06, (h - topT) / 2, -d / 2 + wingD / 2, mats.metal)
      addBox(g, 0.05, h - topT, 0.05, w / 2 - 0.06, (h - topT) / 2, -d / 2 + 0.06, mats.metal)
      addBox(g, returnW - 0.08, h - topT, 0.05, w / 2 - returnW / 2, (h - topT) / 2, d / 2 - 0.06, mats.metal)
      return g
    }

    case 'nightstand': {
      const legH = 0.14
      addFourLegs(g, w, d, legH, 0.02, 0.05, 0.05, mats.wood)
      addBox(g, w, h - legH, d, 0, legH + (h - legH) / 2, 0, mats.wood)
      addBox(g, 0.12, 0.014, 0.022, 0, legH + (h - legH) * 0.3, d / 2 + 0.01, mats.metal)
      addBox(g, 0.12, 0.014, 0.022, 0, legH + (h - legH) * 0.72, d / 2 + 0.01, mats.metal)
      return g
    }

    // =====================================================================
    // BEDS & FREESTANDING STORAGE (9)
    // =====================================================================
    case 'bed-king':
    case 'bed-queen':
    case 'bed-twin': {
      const legH = 0.15
      const frameH = 0.16
      const mattH = 0.25
      addFourLegs(g, w, d, legH, 0.03, 0.08, 0.08, mats.wood)
      // Platform base
      addBox(g, w, frameH, d, 0, legH + frameH / 2, 0, mats.wood)
      // Upholstered headboard at -Z
      addBox(g, w + 0.04, h - legH, 0.12, 0, legH + (h - legH) / 2, -d / 2 + 0.06, mats.fabric)
      // Mattress
      const mattY = legH + frameH + mattH / 2 - 0.03
      addBox(g, w - 0.08, mattH, d - 0.18, 0, mattY, 0.05, mats.accentFabric)
      // Folded duvet / comforter
      addBox(g, w - 0.04, mattH * 0.76, d * 0.64, 0, mattY + 0.04, d * 0.16, mats.fabric)
      // Pillows
      const pillowCount = params.kind === 'bed-twin' ? 1 : 2
      const pw = (w - 0.32) / pillowCount - 0.06
      for (let i = 0; i < pillowCount; i++) {
        const px = pillowCount === 1 ? 0 : (i === 0 ? -w * 0.22 : w * 0.22)
        addBox(g, pw, 0.16, 0.42, px, mattY + mattH / 2 + 0.07, -d / 2 + 0.38, mats.accentFabric, 0.16)
      }
      return g
    }

    case 'bunk-bed': {
      const post = 0.065
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(g, post, h, post, sx * (w / 2 - post / 2), h / 2, sz * (d / 2 - post / 2), mats.wood)
        }
      }
      // Lower & upper bunk frames + mattresses
      for (const levelY of [0.32, h * 0.62]) {
        addBox(g, w - 0.04, 0.1, d - 0.04, 0, levelY, 0, mats.wood)
        addBox(g, w - 0.12, 0.18, d - 0.14, 0, levelY + 0.14, 0, mats.accentFabric)
        addBox(g, w - 0.12, 0.12, 0.36, 0, levelY + 0.26, -d / 2 + 0.3, mats.fabric)
      }
      // Upper safety rail + ladder
      addBox(g, 0.03, 0.24, d - 0.16, -w / 2 + 0.03, h * 0.62 + 0.3, 0, mats.wood)
      addBox(g, 0.03, 0.24, d * 0.6, w / 2 - 0.03, h * 0.62 + 0.3, -d * 0.16, mats.wood)
      // Ladder rungs on +X front
      for (let r = 0; r < 4; r++) {
        addBox(g, 0.03, 0.03, 0.34, w / 2 + 0.02, 0.3 + r * 0.32, d / 2 - 0.28, mats.wood)
      }
      return g
    }

    case 'dresser-6drawer':
    case 'credenza-sideboard':
    case 'media-console': {
      const legH = params.kind === 'media-console' ? 0.14 : 0.16
      const bodyH = h - legH
      addFourLegs(g, w, d, legH, 0.024, 0.08, 0.06, params.kind === 'media-console' ? mats.metal : mats.wood)
      addBox(g, w, bodyH, d, 0, legH + bodyH / 2, 0, mats.wood)
      if (params.kind === 'dresser-6drawer') {
        for (const col of [-1, 1]) {
          for (let row = 0; row < 3; row++) {
            const ry = legH + (row + 0.5) * (bodyH / 3)
            addBox(g, 0.14, 0.015, 0.025, col * (w * 0.24), ry, d / 2 + 0.012, mats.metal)
          }
        }
      } else {
        // Acoustic slats / fluted doors
        const doors = 4
        for (let i = 0; i < doors; i++) {
          const dx = -w / 2 + (i + 0.5) * (w / doors)
          addBox(g, w / doors - 0.03, bodyH - 0.06, 0.018, dx, legH + bodyH / 2, d / 2 + 0.008, mats.darkBase)
          addBox(g, 0.016, 0.12, 0.022, dx + (i % 2 === 0 ? 0.08 : -0.08), legH + bodyH / 2, d / 2 + 0.02, mats.metal)
        }
      }
      return g
    }

    case 'bookshelf-tall': {
      const shelves = 5
      // Side metal uprights
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(g, 0.028, h, 0.028, sx * (w / 2 - 0.02), h / 2, sz * (d / 2 - 0.02), mats.metal)
        }
      }
      const bookColors = ['#3b82f6', '#ef4444', '#f59e0b', '#10b981', '#8b5cf6', '#e2e8f0']
      for (let i = 0; i < shelves; i++) {
        const sy = 0.14 + (i * (h - 0.2)) / (shelves - 1)
        addBox(g, w - 0.02, 0.028, d - 0.02, 0, sy, 0, mats.wood)
        if (i < shelves - 1) {
          // Curated books cluster
          for (let b = 0; b < 5; b++) {
            const bh = 0.2 + ((i + b) % 3) * 0.035
            const bMat = pool.make({ color: bookColors[(i * 3 + b) % bookColors.length]!, roughness: 0.72 })
            addBox(g, 0.038, bh, d * 0.65, -w * 0.34 + b * 0.044 + (i % 2) * 0.32, sy + 0.014 + bh / 2, 0, bMat)
          }
        }
      }
      return g
    }

    case 'wardrobe-armoire': {
      addFourLegs(g, w, d, 0.12, 0.028, 0.06, 0.06, mats.wood, false)
      addBox(g, w, h - 0.12, d, 0, 0.12 + (h - 0.12) / 2, 0, mats.wood)
      addBox(g, 0.012, h - 0.2, 0.015, 0, 0.12 + (h - 0.12) / 2, d / 2 + 0.008, mats.darkBase)
      addBox(g, 0.02, 0.22, 0.03, -0.06, h * 0.56, d / 2 + 0.02, mats.metal)
      addBox(g, 0.02, 0.22, 0.03, 0.06, h * 0.56, d / 2 + 0.02, mats.metal)
      return g
    }

    // =====================================================================
    // SOFT GOODS, LIGHTING & DECOR (8)
    // =====================================================================
    case 'area-rug-rect': {
      const rugHex = FABRIC_FINISH_HEX[params.fabricFinish ?? 'warm-linen'] ?? FABRIC_FINISH_HEX['warm-linen']
      const rugMat = pool.make({
        color: rugHex,
        roughness: 0.94,
        pattern: 'rug-pattern',
      })
      addBox(g, w, h, d, 0, h / 2, 0, rugMat)
      return g
    }

    case 'area-rug-round': {
      const rugHex = FABRIC_FINISH_HEX[params.fabricFinish ?? 'warm-linen'] ?? FABRIC_FINISH_HEX['warm-linen']
      const rugMat = pool.make({
        color: rugHex,
        roughness: 0.94,
        pattern: 'rug-pattern',
      })
      addCyl(g, w / 2, w / 2, h, 0, h / 2, 0, rugMat, 32)
      return g
    }

    case 'floor-lamp-arc': {
      const shadeMat = pool.make({ color: '#fbf5e6', roughness: 0.8, emissive: '#ffdf9e', emissiveIntensity: 0.55 })
      // Marble weighted base
      addCyl(g, 0.18, 0.19, 0.08, 0, 0.04, -d * 0.3, pool.make({ color: '#e5e7eb', roughness: 0.25 }), 20)
      // Vertical stem + angled boom + drum shade
      addCyl(g, 0.014, 0.016, h * 0.82, 0, h * 0.44, -d * 0.3, mats.metal, 12)
      addCyl(g, 0.012, 0.014, d * 0.68, 0, h * 0.88, 0, mats.metal, 10, Math.PI / 2 - 0.25)
      addCyl(g, 0.16, 0.22, 0.26, 0, h * 0.78, d * 0.28, shadeMat, 20)
      return g
    }

    case 'table-lamp': {
      const shadeMat = pool.make({ color: '#fbf5e6', roughness: 0.8, emissive: '#ffdf9e', emissiveIntensity: 0.5 })
      const ceramic = pool.pot('ceramic-white')
      addCyl(g, w * 0.28, w * 0.36, h * 0.5, 0, h * 0.25, 0, ceramic, 18)
      addCyl(g, 0.012, 0.012, h * 0.2, 0, h * 0.55, 0, mats.metal, 10)
      addCyl(g, w * 0.42, w * 0.5, h * 0.42, 0, h * 0.76, 0, shadeMat, 20)
      return g
    }

    case 'wall-art-framed': {
      const canvasMat = pool.make({ color: '#e2d8c8', roughness: 0.78, pattern: 'screen-ambient' })
      addBox(g, w, h, d, 0, h / 2, 0, mats.wood)
      addBox(g, w - 0.07, h - 0.07, 0.015, 0, h / 2, d / 2 + 0.002, canvasMat)
      return g
    }

    case 'floor-mirror': {
      const mirrorGlass = pool.make({ color: '#dce8f2', roughness: 0.06, metalness: 0.92 })
      addBox(g, w, h, 0.04, 0, h / 2, 0, mats.metal, -0.06)
      addBox(g, w - 0.05, h - 0.05, 0.01, 0, h / 2, 0.022, mirrorGlass, -0.06)
      return g
    }

    case 'curtain-drape': {
      // Curtain rod + left/right pleated panels
      addCyl(g, 0.016, 0.016, w + 0.18, 0, h - 0.04, 0, mats.metal, 12, 0, Math.PI / 2)
      const panelW = w * 0.28
      for (const sx of [-1, 1]) {
        for (let p = 0; p < 4; p++) {
          const px = sx * (w / 2 - panelW / 2) + (p - 1.5) * (panelW / 4)
          addCyl(g, 0.045, 0.055, h - 0.08, px, (h - 0.08) / 2, 0.02, mats.fabric, 8)
        }
      }
      return g
    }

    case 'fireplace-mantel-decor': {
      const vaseMat = pool.pot('terracotta')
      addCyl(g, 0.06, 0.09, h, -w * 0.25, h / 2, 0, vaseMat, 16)
      addCyl(g, 0.05, 0.065, h * 0.65, -w * 0.02, h * 0.325, 0.03, pool.pot('ceramic-white'), 16)
      addBox(g, 0.22, 0.035, 0.16, w * 0.24, 0.018, 0, pool.make({ color: '#334155', roughness: 0.7 }))
      addBox(g, 0.19, 0.03, 0.14, w * 0.24, 0.05, 0, pool.make({ color: '#cbd5e1', roughness: 0.7 }))
      return g
    }

    // =====================================================================
    // ARCHITECTURAL & DECORATIVE HARDWIRED LIGHT FIXTURES (8)
    // =====================================================================
    case 'light-chandelier-modern': {
      const globeMat = pool.make({ color: '#fff8eb', roughness: 0.22, emissive: '#ffdf9e', emissiveIntensity: 0.85 })
      addCyl(g, 0.08, 0.08, 0.03, 0, h - 0.015, 0, mats.metal, 16)
      addCyl(g, 0.014, 0.014, h * 0.62, 0, h * 0.68, 0, mats.metal, 10)
      addCyl(g, 0.04, 0.04, 0.06, 0, h * 0.34, 0, mats.metal, 12)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const armLen = w * 0.42
        const arm = new Mesh(new BoxGeometry(0.016, 0.016, armLen), mats.metal)
        arm.position.set(Math.sin(a) * armLen * 0.5, h * 0.34 + (i % 2 === 0 ? 0.04 : -0.04), Math.cos(a) * armLen * 0.5)
        arm.rotation.y = a
        g.add(arm)
        const globe = new Mesh(new SphereGeometry(0.075, 14, 12), globeMat)
        globe.position.set(Math.sin(a) * armLen, h * 0.34 + (i % 2 === 0 ? 0.06 : -0.02), Math.cos(a) * armLen)
        g.add(globe)
      }
      return g
    }

    case 'light-pendant-island': {
      const bulbMat = pool.make({ color: '#fff8eb', roughness: 0.2, emissive: '#ffdf9e', emissiveIntensity: 0.9 })
      addCyl(g, 0.06, 0.06, 0.025, 0, h - 0.012, 0, mats.metal, 14)
      addCyl(g, 0.01, 0.01, h * 0.65, 0, h * 0.66, 0, mats.metal, 10)
      addCyl(g, w * 0.14, w * 0.5, h * 0.3, 0, h * 0.2, 0, mats.metal, 22)
      const bulb = new Mesh(new SphereGeometry(w * 0.18, 12, 10), bulbMat)
      bulb.position.set(0, h * 0.1, 0)
      g.add(bulb)
      return g
    }

    case 'light-recessed-can-6in': {
      const lensMat = pool.make({ color: '#fffaf0', roughness: 0.25, emissive: '#ffe8b8', emissiveIntensity: 0.9 })
      addCyl(g, w * 0.5, w * 0.5, 0.014, 0, h - 0.007, 0, pool.metal('white-powdercoat'), 22)
      addCyl(g, w * 0.38, w * 0.38, 0.012, 0, h - 0.014, 0, lensMat, 20)
      return g
    }

    case 'light-flush-mount-drum': {
      const shadeMat = pool.make({ color: '#fbf6ec', roughness: 0.65, emissive: '#ffe4ad', emissiveIntensity: 0.65 })
      addCyl(g, w * 0.42, w * 0.42, 0.02, 0, h - 0.01, 0, mats.metal, 20)
      addCyl(g, w * 0.5, w * 0.5, h - 0.02, 0, (h - 0.02) / 2, 0, shadeMat, 24)
      return g
    }

    case 'light-wall-sconce': {
      const globeMat = pool.make({ color: '#fff8eb', roughness: 0.22, emissive: '#ffdf9e', emissiveIntensity: 0.85 })
      addCyl(g, 0.055, 0.055, 0.025, 0, h * 0.45, -d * 0.35, mats.metal, 16, Math.PI / 2)
      addCyl(g, 0.012, 0.012, h * 0.55, 0, h * 0.45, 0, mats.metal, 10)
      const globe = new Mesh(new SphereGeometry(w * 0.46, 14, 12), globeMat)
      globe.position.set(0, h * 0.72, 0.02)
      g.add(globe)
      return g
    }

    case 'light-track-spotlight': {
      const lensMat = pool.make({ color: '#fffaf0', roughness: 0.2, emissive: '#ffe8b8', emissiveIntensity: 0.9 })
      addBox(g, w, 0.028, 0.045, 0, h - 0.014, 0, mats.metal)
      for (let i = 0; i < 4; i++) {
        const tx = -w * 0.38 + (i * w * 0.76) / 3
        addCyl(g, 0.036, 0.042, 0.11, tx, h - 0.09, 0.02, mats.metal, 14, 0.45)
        addCyl(g, 0.032, 0.032, 0.01, tx, h - 0.135, 0.045, lensMat, 12, 0.45)
      }
      return g
    }

    case 'light-ceiling-fan-modern': {
      const lensMat = pool.make({ color: '#fff8eb', roughness: 0.25, emissive: '#ffe4ad', emissiveIntensity: 0.8 })
      addCyl(g, 0.075, 0.075, 0.03, 0, h - 0.015, 0, mats.metal, 16)
      addCyl(g, 0.018, 0.018, h * 0.52, 0, h * 0.72, 0, mats.metal, 12)
      addCyl(g, 0.13, 0.13, 0.1, 0, h * 0.42, 0, mats.metal, 20)
      addCyl(g, 0.1, 0.09, 0.045, 0, h * 0.34, 0, lensMat, 18)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        const bladeLen = w * 0.44
        const blade = new Mesh(new BoxGeometry(0.14, 0.016, bladeLen), mats.wood)
        blade.position.set(Math.sin(a) * (bladeLen * 0.5 + 0.08), h * 0.43, Math.cos(a) * (bladeLen * 0.5 + 0.08))
        blade.rotation.y = a
        blade.castShadow = true
        g.add(blade)
      }
      return g
    }

    case 'light-exterior-sconce': {
      const lensMat = pool.make({ color: '#fff7e0', roughness: 0.2, emissive: '#ffd27d', emissiveIntensity: 0.85 })
      addBox(g, w * 0.75, h * 0.75, 0.03, 0, h * 0.5, -d * 0.38, mats.metal)
      addBox(g, w, h, d * 0.7, 0, h * 0.5, 0.01, mats.metal)
      addBox(g, w * 0.76, 0.02, d * 0.56, 0, h - 0.01, 0.01, lensMat)
      addBox(g, w * 0.76, 0.02, d * 0.56, 0, 0.01, 0.01, lensMat)
      return g
    }

    // =====================================================================
    // ARCHITECTURAL HVAC GRATES & RETURN GRILLES (3)
    // =====================================================================
    case 'vent-grate-floor-brass': {
      const plenumDark = pool.make({ color: '#181c22', roughness: 0.82, metalness: 0.2 })
      const rimH = Math.max(0.01, h)
      const rimW = Math.min(0.022, Math.max(0.005, Math.min(w, d) * 0.2))
      const innerD = Math.max(0.005, d - rimW * 2)
      const plenumH = Math.min(rimH * 0.6, Math.max(0.005, rimH * 0.55))
      // Recessed damper backing
      addBox(g, w * 0.86, plenumH, Math.max(0.005, d * 0.78), 0, plenumH / 2, 0, plenumDark)
      // Outer architectural trim frame (4 bars)
      addBox(g, w, rimH, rimW, 0, rimH / 2, -d / 2 + rimW / 2, mats.metal)
      addBox(g, w, rimH, rimW, 0, rimH / 2, d / 2 - rimW / 2, mats.metal)
      addBox(g, rimW, rimH, innerD, -w / 2 + rimW / 2, rimH / 2, 0, mats.metal)
      addBox(g, rimW, rimH, innerD, w / 2 - rimW / 2, rimH / 2, 0, mats.metal)
      // Slotted louver bars
      const louverCount = 7
      const louverW = Math.min(0.01, Math.max(0.005, (w - rimW * 2) / (louverCount * 2)))
      const louverD = Math.max(0.005, innerD - 0.002)
      for (let i = 0; i < louverCount; i++) {
        const lx = -w * 0.36 + (i / (louverCount - 1)) * (w * 0.72)
        addBox(g, louverW, rimH * 0.75, louverD, lx, rimH * 0.55, 0, mats.metal)
      }
      return g
    }

    case 'vent-grate-wall-linear': {
      const plenumDark = pool.make({ color: '#181c22', roughness: 0.82, metalness: 0.2 })
      const frameT = Math.min(0.016, Math.max(0.005, Math.min(w, h) * 0.25))
      const innerW = Math.max(0.005, w - frameT * 2)
      const innerH = Math.max(0.005, h - frameT * 2)
      addBox(g, w * 0.88, h * 0.78, Math.max(0.005, d * 0.45), 0, h / 2, -d * 0.22, plenumDark)
      addBox(g, w, frameT, d, 0, h - frameT / 2, 0, mats.metal)
      addBox(g, w, frameT, d, 0, frameT / 2, 0, mats.metal)
      addBox(g, frameT, innerH, d, -w / 2 + frameT / 2, h / 2, 0, mats.metal)
      addBox(g, frameT, innerH, d, w / 2 - frameT / 2, h / 2, 0, mats.metal)
      // Horizontal architectural linear slot bars
      const barCount = 5
      const barH = Math.min(0.008, Math.max(0.005, innerH * 0.25))
      const padY = Math.min(0.014, Math.max(0, (innerH - barH) * 0.25))
      const yLo = frameT + barH / 2 + padY
      const yHi = Math.max(yLo, h - frameT - barH / 2 - padY)
      for (let i = 0; i < barCount; i++) {
        const ly = yLo + (i / (barCount - 1)) * (yHi - yLo)
        addBox(g, innerW, barH, Math.max(0.005, d * 0.72), 0, ly, d * 0.08, mats.metal)
      }
      return g
    }

    case 'vent-grille-return-flush': {
      const plenumDark = pool.make({ color: '#181c22', roughness: 0.84, metalness: 0.18 })
      const rim = Math.min(0.028, Math.max(0.005, Math.min(w, d) * 0.2))
      const innerW = Math.max(0.005, w - rim * 2)
      const innerD = Math.max(0.005, d - rim * 2)
      const plenumH = Math.min(h * 0.5, Math.max(0.005, h * 0.45))
      addBox(g, w * 0.88, plenumH, d * 0.88, 0, h - plenumH / 2, 0, plenumDark)
      addBox(g, w, h, rim, 0, h / 2, -d / 2 + rim / 2, mats.metal)
      addBox(g, w, h, rim, 0, h / 2, d / 2 - rim / 2, mats.metal)
      addBox(g, rim, h, innerD, -w / 2 + rim / 2, h / 2, 0, mats.metal)
      addBox(g, rim, h, innerD, w / 2 - rim / 2, h / 2, 0, mats.metal)
      const bladeCount = 8
      const bladeD = Math.min(0.012, Math.max(0.005, innerD * 0.25))
      const zSpan = Math.max(0, innerD - bladeD)
      for (let i = 0; i < bladeCount; i++) {
        const lz = -zSpan / 2 + (i / (bladeCount - 1)) * zSpan
        addBox(g, innerW, Math.max(0.005, h * 0.6), bladeD, 0, Math.max(0.0025, h * 0.32), lz, mats.metal)
      }
      return g
    }

    // =====================================================================
    // OUTDOOR & PATIO LIVING (6)
    // =====================================================================
    case 'patio-sofa-set': {
      const teak = pool.wood('teak-outdoor')
      const outCush = pool.fabric('outdoor-sand')
      addFourLegs(g, w, d, 0.2, 0.03, 0.06, 0.06, teak, false)
      addBox(g, w, 0.1, d, 0, 0.25, 0, teak)
      addBox(g, 0.08, 0.44, d, -w / 2 + 0.04, 0.48, 0, teak)
      addBox(g, 0.08, 0.44, d, w / 2 - 0.04, 0.48, 0, teak)
      addBox(g, w, 0.48, 0.07, 0, 0.54, -d / 2 + 0.04, teak)
      addBox(g, w - 0.2, 0.15, d - 0.14, 0, 0.37, 0.03, outCush)
      addBox(g, w - 0.22, 0.36, 0.15, 0, 0.58, -d / 2 + 0.16, outCush, -0.14)
      return g
    }

    case 'patio-dining-table': {
      const teak = pool.wood('teak-outdoor')
      const slats = 7
      const slatD = d / slats - 0.012
      for (let i = 0; i < slats; i++) {
        const sz = -d / 2 + (i + 0.5) * (d / slats)
        addBox(g, w, 0.035, slatD, 0, h - 0.018, sz, teak)
      }
      addFourLegs(g, w, d, h - 0.035, 0.032, 0.1, 0.1, teak, false)
      return g
    }

    case 'adirondack-chair': {
      const teak = pool.wood('teak-outdoor')
      addBox(g, w * 0.72, 0.04, d * 0.65, 0, 0.34, 0.06, teak, -0.22)
      addBox(g, w * 0.72, h * 0.62, 0.04, 0, 0.62, -d * 0.28, teak, -0.32)
      for (const sx of [-1, 1]) {
        addBox(g, 0.13, 0.035, d * 0.78, sx * (w * 0.42), 0.54, 0, teak)
        addBox(g, 0.05, 0.54, 0.07, sx * (w * 0.38), 0.27, d * 0.28, teak)
        addBox(g, 0.05, 0.34, 0.07, sx * (w * 0.38), 0.17, -d * 0.24, teak)
      }
      return g
    }

    case 'patio-umbrella': {
      const canopyMat = pool.fabric('outdoor-sand')
      addCyl(g, 0.24, 0.28, 0.08, 0, 0.04, 0, mats.darkBase, 16)
      addCyl(g, 0.024, 0.026, h - 0.12, 0, (h - 0.12) / 2 + 0.06, 0, mats.metal, 12)
      addCyl(g, 0.05, w / 2, 0.46, 0, h - 0.24, 0, canopyMat, 8)
      return g
    }

    case 'fire-pit-table': {
      const concrete = pool.pot('concrete-trough')
      const ember = pool.make({ color: '#ea580c', roughness: 0.55, emissive: '#f97316', emissiveIntensity: 0.9 })
      addBox(g, w, h, d, 0, h / 2, 0, concrete)
      addBox(g, w * 0.52, 0.06, d * 0.52, 0, h - 0.01, 0, mats.darkBase)
      // Glowing lava stones / fire ring
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const s = new Mesh(new SphereGeometry(0.06, 8, 6), ember)
        s.position.set(Math.cos(a) * w * 0.14, h + 0.02, Math.sin(a) * d * 0.14)
        g.add(s)
      }
      return g
    }

    case 'outdoor-lounger': {
      const teak = pool.wood('teak-outdoor')
      const cush = pool.fabric('outdoor-sand')
      addFourLegs(g, w, d, 0.26, 0.026, 0.08, 0.18, teak, false)
      addBox(g, w, 0.06, d, 0, 0.29, 0, teak)
      addBox(g, w - 0.06, 0.08, d * 0.65, 0, 0.36, d * 0.16, cush)
      addBox(g, w - 0.06, 0.08, d * 0.36, 0, 0.52, -d * 0.32, cush, 0.58)
      return g
    }

    default: {
      // Fallback parametric piece
      addFourLegs(g, w, d, Math.min(0.2, h * 0.25), 0.025, 0.06, 0.06, mats.wood)
      addBox(g, w, h * 0.75, d, 0, h * 0.625, 0, mats.fabric)
      return g
    }
  }
}

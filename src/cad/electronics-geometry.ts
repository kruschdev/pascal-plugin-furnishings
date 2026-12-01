/**
 * Clean-Room MIT Procedural 3D CAD Builders for Consumer Electronics, TVs, Speakers & Computers (14 items).
 *
 * All geometry is emitted in local space grounded at `y = 0` relative to the node's mount elevation.
 * Zero React or `@pascal-app/*` imports.
 */

import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  type MeshStandardMaterial,
  TorusGeometry,
} from 'three'
import { deriveDisplayDimensionsM, getFurnishingSpec } from '../furnishings/catalog'
import type { ElectronicsFinish, ElectronicsMountStyle, ScreenState } from '../furnishings/types'
import { createFurnishingsMaterialPool } from './materials'

export type ElectronicsCadParams = {
  readonly kind: string
  readonly widthM: number
  readonly depthM: number
  readonly heightM: number
  readonly screenDiagonalIn?: number
  readonly mountStyle?: ElectronicsMountStyle
  readonly finish?: ElectronicsFinish
  readonly screenState?: ScreenState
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
): Mesh {
  const m = new Mesh(new BoxGeometry(Math.max(0.004, w), Math.max(0.004, h), Math.max(0.004, d)), mat)
  m.position.set(x, y, z)
  if (rotX) m.rotation.x = rotX
  if (rotY) m.rotation.y = rotY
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
  seg = 18,
  rotX = 0,
): Mesh {
  const m = new Mesh(new CylinderGeometry(Math.max(0.003, rTop), Math.max(0.003, rBot), Math.max(0.004, h), seg), mat)
  m.position.set(x, y, z)
  if (rotX) m.rotation.x = rotX
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function addSpeakerDriver(
  parent: Group,
  x: number,
  y: number,
  z: number,
  radius: number,
  coneMat: MeshStandardMaterial,
  ringMat: MeshStandardMaterial,
) {
  const ring = new Mesh(new TorusGeometry(radius, radius * 0.12, 10, 22), ringMat)
  ring.position.set(x, y, z)
  parent.add(ring)
  addCyl(parent, radius * 0.85, radius * 0.3, 0.016, x, y, z - 0.004, coneMat, 18, Math.PI / 2)
}

export function buildElectronicsCad(params: ElectronicsCadParams): Group {
  const clampDim = (v: number, fallback: number, min: number, max: number): number =>
    Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
  let w = clampDim(params.widthM, 0.8, 0.14, 10)
  const d = clampDim(params.depthM, 0.25, 0.03, 10)
  let h = clampDim(params.heightM, 0.5, 0.06, 6)

  const pool = createFurnishingsMaterialPool()
  // Lazy per-build getters so unused DataTextures / PBR materials are never allocated or leaked.
  const chassis = () => pool.electronics(params.finish ?? 'matte-black')
  const screenMat = () => pool.screen(params.screenState ?? 'ambient')
  const grille = () => pool.acousticGrille('#1d2025')
  const coneMat = () => pool.make({ color: '#17191d', roughness: 0.45, metalness: 0.35 })
  const copperRing = () => pool.make({ color: '#d97706', roughness: 0.25, metalness: 0.85 })
  const ledCyan = () => pool.make({ color: '#38bdf8', roughness: 0.2, emissive: '#38bdf8', emissiveIntensity: 1.2 })
  const silver = () => pool.metal('brushed-nickel')

  const g = new Group()
  g.name = `electronics:${params.kind}`

  // Derive 16:9 display dimensions from screenDiagonalIn when using catalog default width/height
  const spec = getFurnishingSpec(params.kind)
  const usesCatalogDefaults =
    (!Number.isFinite(params.widthM) || params.widthM === spec?.widthM) &&
    (!Number.isFinite(params.heightM) || params.heightM === spec?.heightM)
  const derived = deriveDisplayDimensionsM(params.kind, params.screenDiagonalIn)
  if (derived && usesCatalogDefaults) {
    w = derived.widthM
    h = derived.heightM
  }

  switch (params.kind) {
    case 'tv-oled-wall': {
      // Low-profile VESA wall bracket + ultra-thin OLED panel + emissive display
      addBox(g, w * 0.42, h * 0.42, 0.026, 0, h / 2, -0.014, silver())
      addBox(g, w, h, 0.026, 0, h / 2, 0.006, chassis())
      addBox(g, w - 0.022, h - 0.024, 0.008, 0, h / 2, 0.02, screenMat())
      // Status LED dot
      addBox(g, 0.018, 0.006, 0.006, 0, 0.01, 0.022, ledCyan())
      return g
    }

    case 'tv-oled-stand': {
      const standH = 0.085
      const panelH = h - standH
      // Weighted base plate + center neck
      addBox(g, w * 0.34, 0.018, Math.max(0.2, d), 0, 0.009, 0, silver())
      addBox(g, 0.14, standH + 0.06, 0.04, 0, standH / 2 + 0.02, -0.03, chassis())
      // Ultra-slim display
      addBox(g, w, panelH, 0.028, 0, standH + panelH / 2, 0, chassis())
      addBox(g, w - 0.022, panelH - 0.024, 0.008, 0, standH + panelH / 2, 0.016, screenMat())
      return g
    }

    case 'projector-ceiling': {
      // Ceiling pole + laser projector body + recessed glass lens
      addCyl(g, 0.02, 0.02, h * 0.45, 0, h * 0.77, 0, silver(), 12)
      addBox(g, w, h * 0.46, d, 0, h * 0.34, 0, chassis())
      addCyl(g, 0.055, 0.055, 0.04, 0, h * 0.34, d / 2 + 0.01, silver(), 20, Math.PI / 2)
      addCyl(g, 0.044, 0.044, 0.02, 0, h * 0.34, d / 2 + 0.025, pool.glass('#38bdf8', 0.75), 20, Math.PI / 2)
      return g
    }

    case 'projector-screen': {
      const border = 0.055
      addBox(g, w, h, d, 0, h / 2, 0, chassis())
      addBox(
        g,
        w - border * 2,
        h - border * 2,
        0.008,
        0,
        h / 2,
        d / 2 + 0.002,
        params.screenState === 'off'
          ? pool.make({ color: '#e5e7eb', roughness: 0.85 })
          : screenMat(),
      )
      return g
    }

    case 'soundbar-dolby': {
      addBox(g, w, h, d, 0, h / 2, 0, chassis())
      addBox(g, w - 0.03, h - 0.016, 0.01, 0, h / 2, d / 2 + 0.003, grille())
      addBox(g, 0.05, 0.008, 0.008, 0, h * 0.5, d / 2 + 0.008, ledCyan())
      return g
    }

    case 'speaker-tower': {
      // Plinth base + tall enclosure + tweeter + midrange + dual woofers
      addBox(g, w + 0.05, 0.03, d + 0.05, 0, 0.015, 0, silver())
      addBox(g, w, h - 0.03, d, 0, 0.03 + (h - 0.03) / 2, 0, chassis())
      addBox(g, w - 0.03, h - 0.08, 0.01, 0, 0.03 + (h - 0.03) / 2, d / 2 + 0.003, grille())
      addSpeakerDriver(g, 0, h * 0.84, d / 2 + 0.012, w * 0.16, coneMat(), silver())
      addSpeakerDriver(g, 0, h * 0.65, d / 2 + 0.012, w * 0.28, coneMat(), copperRing())
      addSpeakerDriver(g, 0, h * 0.42, d / 2 + 0.012, w * 0.34, coneMat(), copperRing())
      addSpeakerDriver(g, 0, h * 0.21, d / 2 + 0.012, w * 0.34, coneMat(), copperRing())
      return g
    }

    case 'speaker-bookshelf': {
      addBox(g, w, 0.02, d, 0, 0.01, 0, silver())
      addBox(g, w, h - 0.02, d, 0, 0.02 + (h - 0.02) / 2, 0, chassis())
      addSpeakerDriver(g, 0, h * 0.72, d / 2 + 0.01, w * 0.18, coneMat(), silver())
      addSpeakerDriver(g, 0, h * 0.36, d / 2 + 0.01, w * 0.33, coneMat(), copperRing())
      return g
    }

    case 'speaker-center': {
      addBox(g, w, h, d, 0, h / 2, 0, chassis())
      addSpeakerDriver(g, -w * 0.3, h * 0.5, d / 2 + 0.01, h * 0.34, coneMat(), copperRing())
      addSpeakerDriver(g, 0, h * 0.5, d / 2 + 0.01, h * 0.2, coneMat(), silver())
      addSpeakerDriver(g, w * 0.3, h * 0.5, d / 2 + 0.01, h * 0.34, coneMat(), copperRing())
      return g
    }

    case 'subwoofer-powered': {
      // Vibration feet + sealed cube + 12" woofer
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(g, 0.025, 0.025, 0.03, sx * (w * 0.38), 0.015, sz * (d * 0.38), silver(), 10)
        }
      }
      addBox(g, w, h - 0.03, d, 0, 0.03 + (h - 0.03) / 2, 0, chassis())
      addSpeakerDriver(g, 0, h * 0.52, d / 2 + 0.012, Math.min(w, h) * 0.38, coneMat(), copperRing())
      return g
    }

    case 'av-receiver-rack': {
      // Stacked AVR + media streamer + OLED readout + dual volume dials
      addBox(g, w, h * 0.58, d, 0, h * 0.29, 0, chassis())
      addBox(g, w * 0.96, h * 0.32, d * 0.9, 0, h * 0.78, 0, chassis())
      addBox(g, w * 0.42, 0.045, 0.01, 0, h * 0.34, d / 2 + 0.005, ledCyan())
      addCyl(g, 0.028, 0.028, 0.024, -w * 0.36, h * 0.34, d / 2 + 0.012, silver(), 16, Math.PI / 2)
      addCyl(g, 0.028, 0.028, 0.024, w * 0.36, h * 0.34, d / 2 + 0.012, silver(), 16, Math.PI / 2)
      return g
    }

    case 'turntable-hifi': {
      const plinthMat = pool.wood('american-walnut')
      addBox(g, w, 0.055, d, 0, 0.038, 0, plinthMat)
      // Vinyl record platter
      addCyl(g, d * 0.42, d * 0.42, 0.018, -w * 0.08, 0.074, 0, coneMat(), 28)
      addCyl(g, 0.048, 0.048, 0.02, -w * 0.08, 0.076, 0, pool.make({ color: '#dc2626', roughness: 0.4 }), 18)
      // Tonearm
      addCyl(g, 0.02, 0.02, 0.03, w * 0.34, 0.08, -d * 0.28, silver(), 12)
      addBox(g, 0.012, 0.012, d * 0.6, w * 0.28, 0.095, 0, silver(), 0, 0.24)
      // Clear dust cover
      addBox(g, w * 0.98, h - 0.06, d * 0.98, 0, 0.065 + (h - 0.06) / 2, 0, pool.glass('#ffffff', 0.16))
      return g
    }

    case 'desktop-pc-dual-monitor':
    case 'desktop-pc-ultrawide':
    case 'laptop-dock-setup': {
      const codeScreen = pool.screen(params.screenState ?? 'code')
      // Desk mat
      addBox(g, w * 0.66, 0.005, d * 0.62, -w * 0.1, 0.0025, d * 0.12, grille())
      // Mechanical keyboard + wireless mouse
      addBox(g, 0.36, 0.022, 0.13, -w * 0.12, 0.015, d * 0.24, chassis())
      addBox(g, 0.065, 0.028, 0.11, w * 0.14, 0.016, d * 0.24, chassis())

      if (params.kind === 'desktop-pc-dual-monitor') {
        // Dual 27" monitors angled inward slightly + mid-tower PC cleanly spaced on right
        for (const [mx, yaw] of [[-0.44, 0.12], [0.12, -0.12]] as const) {
          addCyl(g, 0.018, 0.022, 0.28, mx, 0.14, -d * 0.26, silver(), 10)
          addBox(g, 0.54, 0.33, 0.024, mx, 0.34, -d * 0.22, chassis(), 0, yaw)
          addBox(g, 0.52, 0.31, 0.008, mx, 0.34, -d * 0.205, codeScreen, 0, yaw)
        }
        // Tempered-glass mid-tower PC case on +X side with clear air gap from right monitor
        const pcX = w / 2 - 0.11
        addBox(g, 0.22, 0.46, 0.44, pcX, 0.23, -0.02, chassis())
        addBox(g, 0.008, 0.4, 0.38, pcX - 0.112, 0.23, -0.02, pool.glass('#38bdf8', 0.25))
        // Subtle front fan LED rings
        for (let f = 0; f < 3; f++) {
          const ring = new Mesh(new TorusGeometry(0.048, 0.007, 8, 18), ledCyan())
          ring.position.set(pcX, 0.12 + f * 0.11, 0.202)
          g.add(ring)
        }
      } else if (params.kind === 'desktop-pc-ultrawide') {
        // 3-segment curved 49" super-ultrawide display + SFF tower
        addCyl(g, 0.024, 0.032, 0.26, -0.06, 0.13, -d * 0.26, silver(), 12)
        addBox(g, 0.32, 0.015, 0.22, -0.06, 0.008, -d * 0.24, silver())
        addBox(g, 0.44, 0.34, 0.025, -0.06, 0.33, -d * 0.22, chassis())
        addBox(g, 0.42, 0.32, 0.008, -0.06, 0.33, -d * 0.205, codeScreen)
        addBox(g, 0.36, 0.34, 0.025, -0.44, 0.33, -d * 0.18, chassis(), 0, 0.24)
        addBox(g, 0.34, 0.32, 0.008, -0.44, 0.33, -d * 0.165, codeScreen, 0, 0.24)
        addBox(g, 0.36, 0.34, 0.025, 0.32, 0.33, -d * 0.18, chassis(), 0, -0.24)
        addBox(g, 0.34, 0.32, 0.008, 0.32, 0.33, -d * 0.165, codeScreen, 0, -0.24)
        // Compact SFF workstation tower
        addBox(g, 0.16, 0.32, 0.3, w / 2 - 0.09, 0.16, -0.05, silver())
      } else {
        // Laptop on riser + 32" external display
        addCyl(g, 0.02, 0.025, 0.26, 0.16, 0.13, -d * 0.24, silver(), 12)
        addBox(g, 0.72, 0.42, 0.024, 0.16, 0.34, -d * 0.2, chassis())
        addBox(g, 0.7, 0.4, 0.008, 0.16, 0.34, -d * 0.185, codeScreen)
        // 16" laptop on left riser
        addBox(g, 0.35, 0.016, 0.24, -0.34, 0.08, -0.02, silver(), 0.22, 0.18)
        addBox(g, 0.35, 0.23, 0.012, -0.36, 0.19, -0.14, silver(), -0.18, 0.18)
        addBox(g, 0.33, 0.21, 0.006, -0.36, 0.19, -0.132, codeScreen, -0.18, 0.18)
      }
      return g
    }

    default: {
      addBox(g, w, h, d, 0, h / 2, 0, chassis())
      return g
    }
  }
}

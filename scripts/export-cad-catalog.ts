/**
 * Export all 86 clean-room MIT procedural Furnishings, Lighting, Architectural Grates, Electronics & Botanicals 3D CAD models
 * to binary `.glb` files in `assets/cad/`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { FURNISHINGS_CAD_CATALOG } from '../src/cad/catalog'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const outDir = path.join(rootDir, 'assets', 'cad')
fs.mkdirSync(outDir, { recursive: true })

if (typeof globalThis.FileReader === 'undefined') {
  // @ts-expect-error minimal FileReader polyfill for GLTFExporter in Bun/Node
  globalThis.FileReader = class {
    result: ArrayBuffer | null = null
    onloadend: (() => void) | null = null
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf
        this.onloadend?.()
      })
    }
  }
}

const exporter = new GLTFExporter()

let exported = 0
let totalBytes = 0
for (const part of FURNISHINGS_CAD_CATALOG) {
  const group = part.build()
  // Detach procedural DataTextures during headless Node/Bun GLB export (browser runtime renders them natively)
  group.traverse((obj) => {
    const mesh = obj as {
      isMesh?: boolean
      material?: { map?: unknown; color?: { setHex: (hex: number) => void; getHex: () => number }; emissiveIntensity?: number; needsUpdate?: boolean }
    }
    if (mesh.isMesh && mesh.material && 'map' in mesh.material && mesh.material.map) {
      mesh.material.map = null
      // Preserve sleek dark-glass tone on OLED/monitor screens when DataTexture is detached
      if (mesh.material.color && mesh.material.color.getHex() === 0xffffff && (mesh.material.emissiveIntensity ?? 0) > 0) {
        mesh.material.color.setHex(0x162236)
      }
      mesh.material.needsUpdate = true
    }
  })
  const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res)
        else reject(new Error(`Expected binary ArrayBuffer for ${part.id}`))
      },
      (err) => reject(err),
      { binary: true },
    )
  })
  const bytes = Buffer.from(glb)
  if (bytes.subarray(0, 4).toString('ascii') !== 'glTF') {
    throw new Error(`Invalid GLB header for ${part.id}`)
  }
  fs.writeFileSync(path.join(outDir, `${part.id}.glb`), bytes)
  totalBytes += bytes.length
  exported += 1
}

console.log(
  `Exported ${exported}/${FURNISHINGS_CAD_CATALOG.length} binary .glb Furnishings CAD models (${(totalBytes / 1024).toFixed(1)} KB total) into assets/cad/.`,
)

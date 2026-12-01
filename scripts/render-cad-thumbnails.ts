/**
 * Renders a studio-lit 86-item WebGL contact sheet (`assets/cad-furnishings-catalog.png`),
 * individual thumbnails (`assets/cad/thumbnails/<id>.png`), and `assets/cad/catalog.json`
 * by loading every exported `.glb` via Three.js `GLTFLoader` in headless Chrome (hardware GL-EGL),
 * proving all 86 GLBs parse and render cleanly in a real browser.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FURNISHINGS_CAD_CATALOG } from '../src/cad/catalog'
import { DOMAIN_LABELS } from '../src/furnishings/types'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const cadDir = path.join(rootDir, 'assets', 'cad')
const thumbsDir = path.join(cadDir, 'thumbnails')
fs.mkdirSync(thumbsDir, { recursive: true })

type CatalogMetaItem = {
  id: string
  label: string
  domain: string
  domainLabel: string
  csiDivision: string
  glbBytes: number
  dimensionsMm?: [number, number, number]
}

const catalogItems: CatalogMetaItem[] = FURNISHINGS_CAD_CATALOG.map((part) => {
  const glbPath = path.join(cadDir, `${part.id}.glb`)
  if (!fs.existsSync(glbPath)) {
    throw new Error(`Missing ${glbPath}; run bun run export:cad first.`)
  }
  return {
    id: part.id,
    label: part.label,
    domain: part.domain,
    domainLabel: DOMAIN_LABELS[part.domain],
    csiDivision: part.csiDivision,
    glbBytes: fs.statSync(glbPath).size,
  }
})

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 18px;
    background: #0b1120;
    color: #e2e8f0;
    font-family: system-ui, -apple-system, sans-serif;
    overflow: hidden;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 12px;
    border-bottom: 1px solid rgba(148,163,184,0.22);
    padding-bottom: 8px;
  }
  h1 { margin: 0; font-size: 19px; letter-spacing: -0.01em; }
  .sub { font-size: 11.5px; color: #94a3b8; }
  .grid {
    display: grid;
    grid-template-columns: repeat(14, 1fr);
    gap: 7px;
  }
  .card {
    background: #162033;
    border: 1px solid rgba(148,163,184,0.2);
    border-radius: 8px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .thumb {
    width: 100%;
    height: 115px;
    background: radial-gradient(circle at 50% 35%, #2d3c54 0%, #0f172a 100%);
    display: block;
    object-fit: contain;
  }
  .meta { padding: 5px 6px; display: flex; flex-direction: column; gap: 2px; }
  .title { font-size: 8.5px; font-weight: 700; color: #f8fafc; line-height: 1.2; min-height: 21px; }
  .row { display: flex; justify-content: space-between; gap: 3px; font-size: 7.5px; color: #94a3b8; }
  .badge { color: #4ade80; font-weight: 600; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .slug { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 56%; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "/three/build/three.module.js",
    "three/addons/": "/three/examples/jsm/"
  }
}
</script>
</head>
<body>
  <header>
    <h1>@kruschdev/pascal-plugin-furnishings: ${catalogItems.length} Clean-Room MIT Furnishings, Lighting, Grates, AV &amp; Botanical CAD Models (.glb)</h1>
    <div class="sub">7 Non-Cabinetry Domains: Seating (12) · Tables &amp; Desks (11) · Beds &amp; Storage (9) · TVs/Audio/PCs (14) · Rugs/Lights/Grates/Decor (19) · Outdoor/Patio (6) · Trees, Bushes &amp; Plants (15)</div>
  </header>
  <div id="grid" class="grid"></div>
  <script type="module">
    import * as THREE from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

    const items = await (await fetch('/items.json')).json();
    const grid = document.getElementById('grid');
    const esc = (s) =>
      String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(320, 240);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const loader = new GLTFLoader();
    let rendered = 0;

    for (const item of items) {
      const scene = new THREE.Scene();
      scene.environment = envTex;
      scene.add(new THREE.HemisphereLight(0xf8fafc, 0x334155, 1.4));
      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(2.8, 4.5, 3.8);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x93c5fd, 0.85);
      fill.position.set(-3.0, 1.8, -2.2);
      scene.add(fill);

      const gltf = await loader.loadAsync('/cad/' + encodeURIComponent(item.id) + '.glb');
      const root = gltf.scene;
      root.traverse((obj) => {
        if (obj.isMesh) obj.frustumCulled = false;
      });
      scene.add(root);
      root.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const dimsMm = [
        Math.max(1, Math.round(size.x * 1000)),
        Math.max(1, Math.round(size.y * 1000)),
        Math.max(1, Math.round(size.z * 1000)),
      ];

      const maxDim = Math.max(size.x, size.y, size.z, 0.08);
      const camera = new THREE.PerspectiveCamera(34, 320 / 240, 0.005, 120);
      const dist = maxDim * 2.05;

      const isRug = item.id.includes('rug');
      const isCeilingReturn = item.id === 'vent-grille-return-flush';
      const isFlatWall =
        item.id === 'tv-oled-wall' ||
        item.id === 'projector-screen' ||
        item.id === 'wall-art-framed' ||
        item.id === 'vent-grate-wall-linear';
      const camPos = isRug
        ? new THREE.Vector3(center.x + dist * 0.45, center.y + dist * 0.98, center.z + dist * 0.55)
        : isCeilingReturn
          ? new THREE.Vector3(center.x + dist * 0.48, center.y - dist * 0.72, center.z + dist * 0.62)
          : isFlatWall
            ? new THREE.Vector3(center.x + dist * 0.28, center.y + dist * 0.14, center.z + dist * 0.98)
            : new THREE.Vector3(center.x + dist * 0.58, center.y + dist * 0.4, center.z + dist * 0.88);

      camera.position.copy(camPos);
      camera.lookAt(center);

      renderer.compile(scene, camera);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.render(scene, camera);
      renderer.getContext().finish();
      const dataUrl = renderer.domElement.toDataURL('image/png');

      await fetch('/save-thumb/' + encodeURIComponent(item.id), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dataUrl, dimsMm }),
      });

      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML =
        '<img class="thumb" src="' + esc(dataUrl) + '" />' +
        '<div class="meta">' +
          '<div class="title">' + esc(item.label) + '</div>' +
          '<div class="row"><span class="badge">' + esc(item.domain) + '</span><span>' + (item.glbBytes / 1024).toFixed(1) + ' KB</span></div>' +
          '<div class="row"><span class="slug">' + esc(item.id) + '</span><span>' + esc(dimsMm.join('×')) + 'mm</span></div>' +
        '</div>';
      grid.appendChild(card);
      rendered += 1;
    }

    document.title = 'READY:' + rendered;
    await fetch('/done');
  </script>
</body>
</html>`

let resolveDone: () => void = () => {}
let doneReceived = false
const donePromise = new Promise<void>((r) => {
  resolveDone = r
})
let savedCount = 0
const dimsById = new Map<string, [number, number, number]>()

const threeRoot = path.resolve(rootDir, 'node_modules', 'three')
const resolvedCadRoot = path.resolve(cadDir)
const resolvedThumbsRoot = path.resolve(thumbsDir)
const validCatalogIds = new Set(catalogItems.map((it) => it.id))

function resolveWithin(baseDir: string, unsafeRel: string): string | null {
  let decoded = unsafeRel
  try {
    decoded = decodeURIComponent(unsafeRel)
  } catch {
    return null
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null
  const full = path.resolve(baseDir, `.${path.sep}${decoded}`)
  if (full === baseDir || !full.startsWith(baseDir + path.sep)) return null
  return full
}

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/') {
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
    if (url.pathname === '/items.json') {
      return new Response(JSON.stringify(catalogItems), {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
    }
    if (url.pathname.startsWith('/three/')) {
      const rel = url.pathname.slice('/three/'.length)
      const full = resolveWithin(threeRoot, rel)
      if (!full) return new Response('Forbidden', { status: 403 })
      if (fs.existsSync(full)) {
        return new Response(Bun.file(full), {
          headers: { 'content-type': 'application/javascript; charset=utf-8' },
        })
      }
    }
    if (url.pathname.startsWith('/cad/')) {
      const rel = url.pathname.slice('/cad/'.length)
      const full = resolveWithin(resolvedCadRoot, rel)
      if (!full) return new Response('Forbidden', { status: 403 })
      if (fs.existsSync(full)) {
        return new Response(Bun.file(full))
      }
    }
    if (url.pathname.startsWith('/save-thumb/') && req.method === 'POST') {
      const rawId = url.pathname.slice('/save-thumb/'.length)
      const id = rawId.replace(/[^a-z0-9-]/g, '')
      const thumbPath = resolveWithin(resolvedThumbsRoot, `${id}.png`)
      if (!id || !validCatalogIds.has(id) || !thumbPath) {
        return new Response('Invalid item id', { status: 400 })
      }
      const payload = (await req.json()) as { dataUrl: string; dimsMm: [number, number, number] }
      const b64 = payload.dataUrl.replace(/^data:image\/png;base64,/, '')
      fs.writeFileSync(thumbPath, Buffer.from(b64, 'base64'))
      dimsById.set(id, payload.dimsMm)
      savedCount += 1
      return new Response('ok')
    }
    if (url.pathname === '/done') {
      doneReceived = true
      resolveDone()
      return new Response('ok')
    }
    return new Response('Not found', { status: 404 })
  },
})

const outSheet = path.join(rootDir, 'assets', 'cad-furnishings-catalog.png')
const chromeBin = process.env.CHROME_BIN || '/usr/bin/google-chrome'
const angleBackend = process.env.CHROME_ANGLE || 'gl-egl'

async function runChrome(angle: string): Promise<{ code: number; stderr: string }> {
  const proc = Bun.spawn(
    [
      chromeBin,
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      `--use-angle=${angle}`,
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--virtual-time-budget=60000',
      '--window-size=2560,1440',
      `--screenshot=${outSheet}`,
      `http://127.0.0.1:${server.port}/`,
    ],
    { stdout: 'ignore', stderr: 'pipe' },
  )
  const timer = setTimeout(() => {
    try {
      proc.kill('SIGKILL')
    } catch {}
  }, 85_000)
  try {
    const code = await proc.exited
    const stderr = await new Response(proc.stderr).text()
    return { code, stderr }
  } finally {
    clearTimeout(timer)
    try {
      proc.kill('SIGKILL')
    } catch {}
  }
}

try {
  let res = await runChrome(angleBackend)
  if ((res.code !== 0 || savedCount !== catalogItems.length) && angleBackend !== 'swiftshader') {
    console.warn(`ANGLE=${angleBackend} saved ${savedCount}/${catalogItems.length}; retrying with swiftshader...`)
    savedCount = 0
    doneReceived = false
    res = await runChrome('swiftshader')
  }

  if (res.code !== 0 || !fs.existsSync(outSheet)) {
    console.error('Chrome render failed:', res.stderr)
    process.exit(1)
  }

  if (doneReceived) {
    await donePromise
  }
  if (savedCount !== catalogItems.length) {
    throw new Error(
      `Incomplete CAD thumbnail render: saved ${savedCount}/${catalogItems.length} thumbnails (done=${doneReceived}).`,
    )
  }

  const catalogJson = {
    plugin: '@kruschdev/pascal-plugin-furnishings',
    count: catalogItems.length,
    items: catalogItems.map((it) => ({
      ...it,
      dimensionsMm: dimsById.get(it.id) ?? [0, 0, 0],
      glbPath: `assets/cad/${it.id}.glb`,
      thumbnailPath: `assets/cad/thumbnails/${it.id}.png`,
    })),
  }
  fs.writeFileSync(path.join(cadDir, 'catalog.json'), `${JSON.stringify(catalogJson, null, 2)}\n`)
  console.log(
    `Rendered ${savedCount}/${catalogItems.length} individual thumbnails + contact sheet (${Math.round(fs.statSync(outSheet).size / 1024)} KB) at ${outSheet}`,
  )
} finally {
  server.stop(true)
}

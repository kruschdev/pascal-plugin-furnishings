// @ts-nocheck
/**
 * Renders the punchy ~85s X Launch Video (`1280x720 24fps H.264 + Charon broadcast TTS`),
 * `1280x640` Social Preview PNG, and looping Showcase GIF for `@kruschdev/pascal-plugin-furnishings` v0.2.0.
 *
 * 6-Beat X Launch Cut:
 *   1. Hook + Live Pascal Editor Auto-Furnishing (American Craftsman Bungalow: 5 rooms staged, 0 err / 0 warn)
 *   2. 86 Procedural MIT 3D CAD Models (Live Hardware-EGL 6-Up Studio Turntable + Full 86-Model Contact Sheet)
 *   3. Procedural Botanicals & Outdoor Living (Live Pascal Landscaping + 6-Up Botanicals & Patio Turntable)
 *   4. Cross-Trade Interop (Live Pascal NEC PASS Auto-Wiring + v0.2.0 HVAC Register Grates & Luminaires Turntable)
 *   5. v0.2.0 Spatial Grounding, 10 Pure-Zod Agent Tools, 11 Layout Audits & Unified pascal-bom/1.1 CSI Schedule
 *   6. Open-Source MIT Outro (79/79 Tests, 17,270 Assertions, Live on npm)
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { furnishingsAgentTools } from '../src/agent-tools'
import { FURNISHINGS_CAD_CATALOG } from '../src/cad/catalog'
import { FURNISHINGS_CATALOG } from '../src/furnishings/catalog'
import { DOMAIN_LABELS } from '../src/furnishings/types'

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url))
const ASSETS_DIR = path.join(ROOT_DIR, 'assets')
const CAD_DIR = path.join(ASSETS_DIR, 'cad')
const THREE_ROOT = path.join(ROOT_DIR, 'node_modules', 'three')

const WORK_ROOT = process.env.X_LAUNCH_WORK_DIR || path.join(ROOT_DIR, '.x-launch-work')
const AUDIO_DIR = path.join(WORK_ROOT, 'audio')
const PROC_AUDIO_DIR = path.join(WORK_ROOT, 'audio_proc')
const STILLS_DIR = path.join(WORK_ROOT, 'stills')
const FRAMES_DIR = path.join(WORK_ROOT, 'frames')
const CLIPS_DIR = path.join(WORK_ROOT, 'clips')

const SOURCE_WALKTHROUGH = path.join(ASSETS_DIR, 'demo-walkthrough.mp4')
const CONTACT_SHEET = path.join(ASSETS_DIR, 'cad-furnishings-catalog.png')
const OUT_MP4 = path.join(ASSETS_DIR, 'pascal-furnishings-x-launch.mp4')
const OUT_GIF = path.join(ASSETS_DIR, 'demo-walkthrough.gif')
const OUT_SOCIAL = path.join(ASSETS_DIR, 'social-preview.png')
const COPY_DIR = process.env.X_LAUNCH_COPY_DIR || ''
const TEST_COUNT_LABEL = process.env.FURNISHINGS_TEST_COUNT || '79/79'
const ASSERTION_COUNT_LABEL = process.env.FURNISHINGS_ASSERTIONS || '17,270'

const FPS = 24
const W = 1280
const H = 720

for (const dir of [WORK_ROOT, AUDIO_DIR, PROC_AUDIO_DIR, STILLS_DIR, FRAMES_DIR, CLIPS_DIR]) {
  fs.mkdirSync(dir, { recursive: true })
}

function runFfmpeg(args: string[], label: string) {
  console.log(`[FFMPEG] ${label}`)
  execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

function probeDuration(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' },
  ).trim()
  const sec = Number(out)
  if (!Number.isFinite(sec) || sec <= 0) {
    throw new Error(`Invalid duration (${out}) for ${filePath}`)
  }
  return sec
}

function imgDataUri(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png'
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`
}

async function withManagedBrowser(
  fn: (browser: any) => Promise<void>,
  opts: { headless?: boolean; maxLifetimeMs?: number; args?: string[] } = {},
) {
  const helperPath = process.env.KRUSCH_BROWSER_HELPER
  if (helperPath && fs.existsSync(helperPath)) {
    const mod = await import(helperPath)
    return mod.withBrowser(fn, opts)
  }
  const puppeteer = await import('puppeteer')
  const browser = await puppeteer.default.launch({
    headless: opts.headless ?? true,
    args: opts.args ?? [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=gl-egl',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  })
  const killBrowser = () => {
    try {
      browser.process()?.kill('SIGKILL')
    } catch {}
  }
  process.on('SIGINT', killBrowser)
  process.on('SIGTERM', killBrowser)
  const timeoutMs = opts.maxLifetimeMs ?? 240_000
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        killBrowser()
        reject(new Error(`Browser session timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    })
    return await Promise.race([fn(browser), timeoutPromise])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    process.off('SIGINT', killBrowser)
    process.off('SIGTERM', killBrowser)
    await browser.close().catch(() => {})
    killBrowser()
  }
}

const BEATS = [
  {
    id: '01_hook_live',
    badge: 'LIVE IN PASCAL EDITOR · 1-CLICK AUTO-FURNISH',
    title: 'Zero-Server MIT Furnishings & Landscaping',
    sub: 'Rooms staged from building anatomy · 0 overlaps · 0 doorway egress conflicts',
    script:
      'I built an open-source MIT furnishings and landscape plugin for Pascal Editor. One click stages every room with furniture, AV rigs, architectural lighting, and outdoor plants, with zero overlaps and zero external asset servers.',
  },
  {
    id: '02_cad_turntable',
    badge: '86 PROCEDURAL MIT 3D CAD MODELS (.GLB)',
    title: 'Furniture, OLED TVs, Dolby Audio & Workstations',
    sub: 'Clean-room Three.js procedural geometry · Memoized PBR materials · Full binary GLB export',
    script:
      'All eighty-six items render locally from clean-room procedural Three.js CAD models. Sofas, standing desks, OLED TVs, Dolby soundbars, dual-monitor workstations, chandeliers, and patio sets, all exportable to binary GLB.',
  },
  {
    id: '03_botanicals',
    badge: 'PROCEDURAL BOTANICAL ENGINE + OUTDOOR LIVING',
    title: 'Seeded Trees, Hedges, Houseplants & Patio Sets',
    sub: 'Live season switching (Spring–Winter) · Growth maturity · Foundation root-setback audits',
    script:
      'Exterior landscaping runs on a seeded procedural botanical engine. Shade trees, Japanese maples, hedges, hydrangeas, and potted plants support live season switching, growth maturity, and foundation root-setback audits.',
  },
  {
    id: '04_interop',
    badge: 'CROSS-TRADE ELECTRICAL & HVAC GRATE INTEROP',
    title: 'Auto-Wired NEC Outlets & Auto-Ducted Register Grates',
    sub: 'Publishes electricalDemand to krusch:electrical · 3 architectural grates auto-duct in krusch:hvac',
    script:
      'Every AV rig and hardwired luminaire publishes electrical demand so the Electrical plugin auto-wires behind-TV outlets and three-way switches. And three architectural HVAC register grates auto-duct straight into the HVAC plugin.',
  },
  {
    id: '05_v020_engine',
    badge: 'V0.2.0 · SPATIAL GROUNDING, 10 AGENT TOOLS & PASCAL-BOM/1.1',
    title: 'Wall-Elevation Grounding, Diversity Audits & Priced CSI BOM',
    sub: '10 pure-Zod MCP/Editor tools · 11 ergonomics, clearance & AV rules · CSI Div 12/23/26/27/32',
    script:
      'Version zero-point-two adds ten pure-Zod agent tools with wall-elevation spatial grounding, seven-axis staging diversity checks, eleven ergonomics and clearance rules, and a unified CSI bill of materials.',
  },
  {
    id: '06_outro',
    badge: 'OPEN-SOURCE MIT · LIVE ON NPM & GITHUB',
    title: '@kruschdev/pascal-plugin-furnishings',
    sub: `${TEST_COUNT_LABEL} Tests · ${ASSERTION_COUNT_LABEL} Assertions · 5/5 Entry Boundary Gates · Zero Leaks`,
    script:
      'Seventy-nine tests and over seventeen thousand assertions passing, MIT licensed, and live on npm today. Install at-kruschdev slash pascal-plugin-furnishings.',
  },
]

const LIVE_STATS = {
  cadCount: FURNISHINGS_CAD_CATALOG.length,
  catalogCount: FURNISHINGS_CATALOG.length,
  domainCount: Object.keys(DOMAIN_LABELS).length,
  toolCount: furnishingsAgentTools.tools.length,
  toolNames: furnishingsAgentTools.tools.map((t) => t.name),
}
console.log('[STATS]', JSON.stringify(LIVE_STATS))

// 1. Synthesize & normalize TTS narration (consistent broadcast voice across all 6 beats)
const TTS_VOICE = process.env.TTS_VOICE || 'en-US-AndrewMultilingualNeural'
const beatAudios: { id: string; wavPath: string; procPath: string; duration: number }[] = []
for (const beat of BEATS) {
  const wavPath = path.join(AUDIO_DIR, `${beat.id}.mp3`)
  if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size < 1000) {
    let lastErr: unknown = null
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        console.log(`[TTS] Synthesizing ${beat.id} (${TTS_VOICE}, attempt ${attempt})...`)
        execFileSync(
          'uvx',
          ['--from', 'edge-tts', 'edge-tts', '--voice', TTS_VOICE, '--rate=+3%', '--text', beat.script, '--write-media', wavPath],
          { stdio: ['ignore', 'pipe', 'inherit'] },
        )
        if (fs.existsSync(wavPath) && fs.statSync(wavPath).size >= 1000) {
          lastErr = null
          break
        }
      } catch (err) {
        lastErr = err
        await Bun.sleep(2000 * attempt)
      }
    }
    if (lastErr) throw lastErr
  }
  const procPath = path.join(PROC_AUDIO_DIR, `${beat.id}.m4a`)
  runFfmpeg(
    [
      '-i',
      wavPath,
      '-af',
      'aresample=48000,apad=pad_len=21600,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '1',
      procPath,
    ],
    `Normalize audio ${beat.id}`,
  )
  const duration = probeDuration(procPath)
  beatAudios.push({ id: beat.id, wavPath, procPath, duration })
  console.log(`[AUDIO] ${beat.id}: ${duration.toFixed(2)}s`)
}

// 2. Extract crisp stills from existing live Pascal Editor walkthrough
const STILL_FURNISHED = path.join(STILLS_DIR, 'live-furnished-landscaped.png')
const STILL_ELECTRICAL = path.join(STILLS_DIR, 'live-electrical-interop.png')
runFfmpeg(['-ss', '114', '-i', SOURCE_WALKTHROUGH, '-frames:v', '1', STILL_FURNISHED], 'Extract furnished still')
runFfmpeg(['-ss', '132', '-i', SOURCE_WALKTHROUGH, '-frames:v', '1', STILL_ELECTRICAL], 'Extract electrical still')

// 3. Spin up local static server for Three.js + GLBs
function resolveWithin(baseDir: string, rel: string): string | null {
  const clean = decodeURIComponent(rel).replace(/^\/+/, '')
  if (!clean || clean.includes('\0') || clean.includes('\\')) return null
  const full = path.resolve(baseDir, `.${path.sep}${clean}`)
  if (full === baseDir || !full.startsWith(baseDir + path.sep)) return null
  return full
}

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/three/')) {
      const full = resolveWithin(THREE_ROOT, url.pathname.slice('/three/'.length))
      if (full && fs.existsSync(full)) {
        return new Response(Bun.file(full), { headers: { 'content-type': 'application/javascript; charset=utf-8' } })
      }
    }
    if (url.pathname.startsWith('/cad/')) {
      const full = resolveWithin(CAD_DIR, url.pathname.slice('/cad/'.length))
      if (full && fs.existsSync(full)) {
        return new Response(Bun.file(full))
      }
    }
    return new Response('Not Found', { status: 404 })
  },
})
const BASE_URL = `http://127.0.0.1:${server.port}`

function turntableHtml(
  baseUrl: string,
  headerBadge: string,
  headerTitle: string,
  items: { id: string; label: string; sub: string; accent: string }[],
): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${W}px; height: ${H}px; overflow: hidden;
    background: radial-gradient(circle at 20% 10%, #162238 0%, #090e1a 70%);
    color: #f8fafc; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    display: flex; flex-direction: column; padding: 26px 34px 92px;
  }
  .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
  .pill {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em;
    background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.45); color: #7dd3fc;
  }
  .title { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; color: #f8fafc; }
  .grid {
    flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, 1fr);
    gap: 16px;
  }
  .card {
    position: relative; border-radius: 14px; overflow: hidden;
    background: linear-gradient(180deg, rgba(30, 41, 59, 0.72) 0%, rgba(15, 23, 42, 0.92) 100%);
    border: 1px solid rgba(148, 163, 184, 0.22);
    display: flex; flex-direction: column;
  }
  .stage { position: relative; flex: 1; width: 100%; height: 100%; }
  canvas { display: block; width: 100% !important; height: 100% !important; }
  .meta {
    position: absolute; left: 12px; right: 12px; bottom: 10px;
    background: rgba(9, 14, 26, 0.82); backdrop-filter: blur(8px);
    border: 1px solid rgba(148, 163, 184, 0.2); border-radius: 9px; padding: 7px 10px;
    display: flex; justify-content: space-between; align-items: center;
  }
  .name { font-size: 13px; font-weight: 700; color: #f8fafc; }
  .sub { font-size: 11px; color: #94a3b8; font-weight: 600; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "${baseUrl}/three/build/three.module.js",
    "three/addons/": "${baseUrl}/three/examples/jsm/"
  }
}
</script>
</head>
<body>
  <div class="top">
    <div class="title">${headerTitle}</div>
    <div class="pill">${headerBadge}</div>
  </div>
  <div class="grid" id="grid"></div>
  <script type="module">
    import * as THREE from 'three'
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

    const ITEMS = ${JSON.stringify(items)}
    const grid = document.getElementById('grid')
    const loader = new GLTFLoader()
    const scenes = []

    for (const item of ITEMS) {
      const card = document.createElement('div')
      card.className = 'card'
      card.innerHTML = '<div class="stage"></div><div class="meta"><span class="name">' + item.label + '</span><span class="sub" style="color:' + item.accent + '">' + item.sub + '</span></div>'
      grid.appendChild(card)
      const stage = card.querySelector('.stage')
      const rect = stage.getBoundingClientRect()
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
      renderer.setPixelRatio(1)
      renderer.setSize(Math.round(rect.width), Math.round(rect.height))
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.18
      stage.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(34, rect.width / rect.height, 0.05, 100)
      const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 1.35)
      scene.add(hemi)
      const key = new THREE.DirectionalLight(0xffffff, 1.75)
      key.position.set(4, 6, 5)
      scene.add(key)
      const rim = new THREE.DirectionalLight(0x38bdf8, 0.85)
      rim.position.set(-4, 3, -4)
      scene.add(rim)

      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(1.6, 36),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9, metalness: 0.05, transparent: true, opacity: 0.55 }),
      )
      floor.rotation.x = -Math.PI / 2
      scene.add(floor)

      const pivot = new THREE.Group()
      scene.add(pivot)

      const gltf = await loader.loadAsync('${baseUrl}/cad/' + item.id + '.glb')
      const root = gltf.scene
      const box = new THREE.Box3().setFromObject(root)
      const size = box.getSize(new THREE.Vector3())
      const center = box.getCenter(new THREE.Vector3())
      const maxDim = Math.max(size.x, size.y, size.z, 0.1)
      const scale = 1.65 / maxDim
      root.scale.setScalar(scale)
      root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
      pivot.add(root)

      camera.position.set(0, 1.15, 2.75)
      camera.lookAt(0, (size.y * scale) * 0.42, 0)
      renderer.render(scene, camera)
      scenes.push({ renderer, scene, camera, pivot })
    }

    window.__setAngle = (rad) => {
      for (let i = 0; i < scenes.length; i++) {
        scenes[i].pivot.rotation.y = rad + i * 0.35
        scenes[i].renderer.render(scenes[i].scene, scenes[i].camera)
      }
    }
    window.__ready = true
  </script>
</body>
</html>`
}

function v020DashboardHtml(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${W}px; height: ${H}px; overflow: hidden;
    background: radial-gradient(circle at 80% 15%, #172554 0%, #090e1a 65%);
    color: #f8fafc; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    padding: 34px 42px 96px; display: flex; flex-direction: column; gap: 20px;
  }
  .hdr { display: flex; justify-content: space-between; align-items: center; }
  .pill {
    padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em;
    background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(16, 185, 129, 0.5); color: #6ee7b7;
  }
  h1 { font-size: 32px; font-weight: 800; letter-spacing: -0.02em; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
  .kpi {
    background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 14px; padding: 18px 20px;
  }
  .kpi .num { font-size: 34px; font-weight: 800; color: #38bdf8; }
  .kpi .lbl { font-size: 13px; color: #94a3b8; margin-top: 4px; font-weight: 600; }
  .cols { display: grid; grid-template-columns: 1.15fr 1fr; gap: 18px; flex: 1; }
  .panel {
    background: rgba(15, 23, 42, 0.82); border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 14px; padding: 20px 22px; display: flex; flex-direction: column; gap: 12px;
  }
  .panel h2 { font-size: 15px; font-weight: 700; color: #7dd3fc; text-transform: uppercase; letter-spacing: 0.06em; }
  .tools { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .tool {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
    padding: 8px 10px; border-radius: 8px; background: rgba(30, 41, 59, 0.85);
    border: 1px solid rgba(56, 189, 248, 0.22); color: #e2e8f0;
  }
  .tool.new { border-color: rgba(16, 185, 129, 0.55); color: #6ee7b7; background: rgba(6, 78, 59, 0.35); }
  .rule {
    display: flex; justify-content: space-between; align-items: center;
    padding: 9px 12px; border-radius: 8px; background: rgba(30, 41, 59, 0.72);
    font-size: 13px; border-left: 3px solid #38bdf8;
  }
  .rule b { color: #f8fafc; }
  .rule span { color: #94a3b8; font-size: 12px; }
</style>
</head>
<body>
  <div class="hdr">
    <h1>v0.2.0 Architecture: Spatial Grounding, Audits & Unified BOM</h1>
    <div class="pill">PASCAL-BOM/1.1 · ZERO REACT IN CORE</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="num">${LIVE_STATS.cadCount}</div><div class="lbl">Procedural MIT .glb Models</div></div>
    <div class="kpi"><div class="num">${LIVE_STATS.toolCount}</div><div class="lbl">Pure-Zod Agent & MCP Tools</div></div>
    <div class="kpi"><div class="num">11</div><div class="lbl">Deterministic Layout Audits</div></div>
    <div class="kpi"><div class="num">5 CSI</div><div class="lbl">Div 12 · 23 · 26 · 27 · 32 BOM</div></div>
  </div>
  <div class="cols">
    <div class="panel">
      <h2>10 Pure-Zod Agent Tools (MCP & Pascal AI Chat)</h2>
      <div class="tools">
        ${LIVE_STATS.toolNames
          .map((n) => {
            const isNew = n.includes('compile_render_prompt') || n.includes('directions_diversity')
            return `<div class="tool ${isNew ? 'new' : ''}">${n}${isNew ? ' ★' : ''}</div>`
          })
          .join('')}
      </div>
    </div>
    <div class="panel">
      <h2>Deterministic Audit & Grounding Gates</h2>
      <div class="rule"><b>FRN-CLR-01..03</b><span>3D OBB SAT overlaps · 36" egress · window occlusion</span></div>
      <div class="rule"><b>FRN-ERG / AV-01..02</b><span>Sofa reach · THX FOV distance · stereo symmetry</span></div>
      <div class="rule"><b>FRN-ELC-01..02</b><span>15A/1440W AV load check · krusch:electrical outlets</span></div>
      <div class="rule"><b>FRN-BOT-01..03</b><span>Tree foundation root setback · canopy crowding</span></div>
      <div class="rule" style="border-left-color:#10b981"><b>Roomsmith Grounding</b><span>Wall-elevation chirality + 7-axis staging diversity</span></div>
    </div>
  </div>
</body>
</html>`
}

function outroHtml(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${W}px; height: ${H}px; overflow: hidden;
    background: radial-gradient(circle at 50% 30%, #172554 0%, #090e1a 72%);
    color: #f8fafc; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
    padding-bottom: 50px;
  }
  .pill {
    padding: 8px 18px; border-radius: 999px; font-size: 13px; font-weight: 700; letter-spacing: 0.1em;
    background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.5); color: #7dd3fc;
  }
  h1 { font-size: 46px; font-weight: 800; letter-spacing: -0.025em; }
  .cmd {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 22px;
    padding: 16px 28px; border-radius: 12px; background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(56, 189, 248, 0.45); color: #38bdf8;
    box-shadow: 0 18px 45px rgba(0, 0, 0, 0.45);
  }
  .badges { display: flex; gap: 14px; margin-top: 6px; }
  .b {
    padding: 9px 16px; border-radius: 10px; font-size: 14px; font-weight: 700;
    background: rgba(16, 185, 129, 0.14); border: 1px solid rgba(16, 185, 129, 0.4); color: #6ee7b7;
  }
  .url { font-size: 18px; color: #94a3b8; font-weight: 600; margin-top: 8px; }
</style>
</head>
<body>
  <div class="pill">OPEN-SOURCE MIT · PASCAL EDITOR PLUGIN API V1</div>
  <h1>@kruschdev/pascal-plugin-furnishings</h1>
  <div class="cmd">npm install @kruschdev/pascal-plugin-furnishings</div>
  <div class="badges">
    <div class="b">${TEST_COUNT_LABEL} Tests Passing</div>
    <div class="b">${ASSERTION_COUNT_LABEL} Assertions</div>
    <div class="b">86 MIT .glb Models</div>
    <div class="b">10 Zod Agent Tools</div>
  </div>
  <div class="url">github.com/kruschdev/pascal-plugin-furnishings</div>
</body>
</html>`
}

function socialPreviewHtml(opts: { liveFurnished: string; thumbs: { src: string; label: string }[]; liveElectrical: string }): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 640px; overflow: hidden;
    background: linear-gradient(155deg, #0b1120 0%, #0f172a 55%, #090e1a 100%);
    color: #f8fafc; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    padding: 26px 32px 22px; display: flex; flex-direction: column; justify-content: space-between;
  }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .left-hdr { display: flex; flex-direction: column; gap: 8px; max-width: 820px; }
  .pill {
    display: inline-block; align-self: flex-start;
    padding: 5px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em;
    background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.45); color: #7dd3fc;
  }
  h1 { font-size: 38px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.05; }
  .desc { font-size: 15.5px; color: #cbd5e1; line-height: 1.38; }
  .right-pills { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; }
  .rp-green {
    padding: 6px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
    background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(16, 185, 129, 0.5); color: #6ee7b7;
  }
  .rp-blue {
    padding: 6px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
    background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.45); color: #7dd3fc;
  }
  .cards { display: grid; grid-template-columns: 1.05fr 1fr 1.05fr; gap: 16px; height: 378px; margin-top: 10px; }
  .card {
    position: relative; border-radius: 14px; overflow: hidden;
    background: #0f172a; border: 1px solid rgba(148, 163, 184, 0.25);
  }
  .card > img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .mosaic {
    width: 100%; height: 100%; padding: 10px 10px 62px;
    display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); gap: 7px;
    background: radial-gradient(circle at 50% 35%, #1e293b 0%, #0b1120 100%);
  }
  .tile {
    border-radius: 8px; overflow: hidden;
    background: radial-gradient(circle at 50% 35%, #2d3c54 0%, #0f172a 100%);
    border: 1px solid rgba(148, 163, 184, 0.2);
    display: flex; align-items: center; justify-content: center; padding: 3px;
  }
  .tile img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .cap {
    position: absolute; left: 10px; right: 10px; bottom: 10px;
    background: rgba(9, 14, 26, 0.9); border: 1px solid rgba(148, 163, 184, 0.28);
    border-radius: 9px; padding: 8px 12px; font-size: 12.5px; line-height: 1.3; color: #e2e8f0;
  }
  .cap b { color: #38bdf8; }
  .foot {
    display: flex; justify-content: space-between; align-items: center;
    font-size: 13.5px; color: #94a3b8; font-weight: 600; padding-top: 6px;
  }
  .foot .url { color: #7dd3fc; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
</style>
</head>
<body>
  <div class="top">
    <div class="left-hdr">
      <div class="pill">OPEN-SOURCE MIT · PASCAL EDITOR PLUGIN</div>
      <h1>@kruschdev/pascal-plugin-furnishings</h1>
      <div class="desc">Stage complete interiors and procedural landscapes with 86 zero-server MIT 3D CAD models, live Electrical &amp; HVAC grate interop, spatial grounding, and CSI BOMs.</div>
    </div>
    <div class="right-pills">
      <div class="rp-green">${TEST_COUNT_LABEL} Tests Passing · ${ASSERTION_COUNT_LABEL} Assertions</div>
      <div class="rp-blue">86 MIT GLBs · 10 Agent Tools · pascal-bom/1.1</div>
    </div>
  </div>
  <div class="cards">
    <div class="card">
      <img src="${opts.liveFurnished}" style="object-position: 62% center;" />
      <div class="cap"><b>Live in Pascal:</b> 1-Click Auto-Furnish &amp; Landscaping ($19.4K · 0 Err)</div>
    </div>
    <div class="card">
      <div class="mosaic">
        ${opts.thumbs.map((t) => `<div class="tile"><img src="${t.src}" alt="${t.label}" /></div>`).join('')}
      </div>
      <div class="cap"><b>86 Procedural MIT CAD Models:</b> Furniture, AV, Botanicals &amp; HVAC Grates</div>
    </div>
    <div class="card">
      <img src="${opts.liveElectrical}" style="object-position: 62% center;" />
      <div class="cap"><b>Cross-Trade Interop:</b> Auto-Wired NEC Outlets &amp; Auto-Ducted Grates</div>
    </div>
  </div>
  <div class="foot">
    <div>7 Domains · Procedural Botanicals · Roomsmith Spatial Grounding · 11 Layout Audits</div>
    <div class="url">github.com/kruschdev/pascal-plugin-furnishings</div>
  </div>
</body>
</html>`
}

// 4. Render WebGL turntables, dashboard/outro cards & social-preview.png via hardware-EGL Chrome
const TURNTABLE_SETS = [
  {
    key: 'tt_cad',
    badge: '86 CLEAN-ROOM MIT .GLB MODELS · ZERO EXTERNAL SERVER',
    title: 'Furniture, OLED TVs, Dolby Audio & Workstations',
    frames: 72,
    items: [
      { id: 'sofa-sectional-l', label: 'L-Shaped Sectional Sofa', sub: 'CSI 12 51 00', accent: '#38bdf8' },
      { id: 'tv-oled-wall', label: '65" Wall-Mounted 4K OLED TV', sub: 'CSI 27 41 00', accent: '#a78bfa' },
      { id: 'desktop-pc-ultrawide', label: '49" Curved Ultrawide PC Rig', sub: 'CSI 27 41 00', accent: '#a78bfa' },
      { id: 'soundbar-dolby', label: 'Dolby Atmos Soundbar', sub: 'CSI 27 41 00', accent: '#a78bfa' },
      { id: 'standing-desk', label: 'Dual-Motor Standing Desk', sub: 'CSI 12 51 00', accent: '#38bdf8' },
      { id: 'light-chandelier-modern', label: '6-Globe Modern Chandelier', sub: 'CSI 26 51 00', accent: '#fbbf24' },
    ],
  },
  {
    key: 'tt_botanicals',
    badge: 'SEEDED PROCEDURAL BOTANICALS · SPRING / SUMMER / AUTUMN / WINTER',
    title: 'Trees, Hedges, Houseplants & Outdoor Living',
    frames: 72,
    items: [
      { id: 'tree-maple-japanese', label: 'Japanese Red Maple Tree', sub: 'CSI 32 93 00', accent: '#34d399' },
      { id: 'tree-oak-deciduous', label: 'Mature Red Oak Shade Tree', sub: 'CSI 32 93 00', accent: '#34d399' },
      { id: 'bush-flowering-hydrangea', label: 'Flowering Hydrangea Shrub', sub: 'CSI 32 93 00', accent: '#34d399' },
      { id: 'plant-monstera-potted', label: 'Potted Monstera Deliciosa', sub: 'CSI 12 45 00', accent: '#34d399' },
      { id: 'patio-sofa-set', label: 'Teak Outdoor Patio Sofa', sub: 'CSI 12 93 00', accent: '#fb923c' },
      { id: 'fire-pit-table', label: 'Architectural Gas Fire Pit', sub: 'CSI 12 93 00', accent: '#fb923c' },
    ],
  },
  {
    key: 'tt_interop',
    badge: 'V0.2.0 CROSS-TRADE INTEROP · ELECTRICAL + HVAC AUTO-DUCTING',
    title: 'Architectural HVAC Register Grates & Hardwired Luminaires',
    frames: 72,
    items: [
      { id: 'vent-grate-floor-brass', label: '4×10" Brass Floor Register Grate', sub: 'HVAC Auto-Duct', accent: '#fbbf24' },
      { id: 'vent-grate-wall-linear', label: '12×6" Linear Wall Supply Grate', sub: 'HVAC Auto-Duct', accent: '#fbbf24' },
      { id: 'vent-grille-return-flush', label: '20×20" Flush Return Air Grille', sub: 'HVAC Auto-Duct', accent: '#fbbf24' },
      { id: 'light-ceiling-fan-modern', label: '52" 3-Blade LED Ceiling Fan', sub: 'NEC Auto-Wire', accent: '#38bdf8' },
      { id: 'light-wall-sconce', label: 'Brass & Opal Wall Sconce', sub: 'NEC Auto-Wire', accent: '#38bdf8' },
      { id: 'speaker-tower', label: 'Floorstanding Hi-Fi Tower', sub: 'THX AV Audit', accent: '#a78bfa' },
    ],
  },
]

const STILL_DASHBOARD = path.join(STILLS_DIR, 'v020-dashboard.png')
const STILL_OUTRO = path.join(STILLS_DIR, 'mit-outro.png')
const STILL_SOCIAL_CAD = path.join(STILLS_DIR, 'social-cad-hero.png')

try {
  await withManagedBrowser(
    async (browser) => {
      const page = await browser.newPage()
      await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 })

      for (const tt of TURNTABLE_SETS) {
        const outDir = path.join(FRAMES_DIR, tt.key)
        fs.mkdirSync(outDir, { recursive: true })
        const lastFrame = path.join(outDir, `f_${String(tt.frames - 1).padStart(4, '0')}.jpg`)
        if (fs.existsSync(lastFrame) && (tt.key !== 'tt_cad' || fs.existsSync(STILL_SOCIAL_CAD))) {
          console.log(`[WEBGL] Reusing cached ${tt.key} (${tt.frames} frames)`)
          continue
        }
        console.log(`[WEBGL] Rendering ${tt.key} (${tt.frames} frames)...`)
        const ttPage = await browser.newPage()
        try {
          await ttPage.setViewport({ width: W, height: H, deviceScaleFactor: 1 })
          await ttPage.setContent(turntableHtml(BASE_URL, tt.badge, tt.title, tt.items), {
            waitUntil: 'domcontentloaded',
            timeout: 60_000,
          })
          await ttPage.waitForFunction(() => window.__ready === true, { timeout: 60_000 })
          for (let f = 0; f < tt.frames; f++) {
            const rad = (f / tt.frames) * Math.PI * 2
            await ttPage.evaluate((a) => window.__setAngle(a), rad)
            const framePath = path.join(outDir, `f_${String(f).padStart(4, '0')}.jpg`)
            await ttPage.screenshot({ path: framePath, type: 'jpeg', quality: 92 })
            if (tt.key === 'tt_cad' && f === 8) {
              await ttPage.screenshot({ path: STILL_SOCIAL_CAD, type: 'png' })
            }
          }
        } finally {
          await ttPage.close().catch(() => {})
        }
      }

      // Dashboard & Outro cards
      await page.setContent(v020DashboardHtml(), { waitUntil: 'load' })
      await page.screenshot({ path: STILL_DASHBOARD })
      await page.setContent(outroHtml(), { waitUntil: 'load' })
      await page.screenshot({ path: STILL_OUTRO })

      // 1280x640 Social Preview PNG (with crisp 3x3 CAD studio mosaic)
      const socialThumbIds = [
        'sofa-sectional-l',
        'tv-oled-wall',
        'desktop-pc-ultrawide',
        'light-chandelier-modern',
        'vent-grate-floor-brass',
        'patio-sofa-set',
        'tree-maple-japanese',
        'bush-flowering-hydrangea',
        'plant-monstera-potted',
      ]
      const socialThumbs = socialThumbIds.map((id) => ({
        label: id,
        src: imgDataUri(path.join(CAD_DIR, 'thumbnails', `${id}.png`)),
      }))
      await page.setViewport({ width: 1280, height: 640, deviceScaleFactor: 1 })
      await page.setContent(
        socialPreviewHtml({
          liveFurnished: imgDataUri(STILL_FURNISHED),
          thumbs: socialThumbs,
          liveElectrical: imgDataUri(STILL_ELECTRICAL),
        }),
        { waitUntil: 'load' },
      )
      await page.screenshot({ path: OUT_SOCIAL })
      console.log(`[SOCIAL] Rendered ${OUT_SOCIAL}`)
    },
    { headless: true, maxLifetimeMs: 240_000 },
  )
} finally {
  server.stop(true)
}

// 5. Build lower-third overlay PNGs via ffmpeg drawbox/drawtext or clean mux per beat
function buildClipFromTurntable(ttKey: string, duration: number, outClip: string) {
  const inputPattern = path.join(FRAMES_DIR, ttKey, 'f_%04d.jpg')
  runFfmpeg(
    [
      '-stream_loop',
      '-1',
      '-framerate',
      String(FPS),
      '-i',
      inputPattern,
      '-t',
      duration.toFixed(3),
      '-vf',
      `scale=${W}:${H},format=yuv420p`,
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-r',
      String(FPS),
      outClip,
    ],
    `Encode turntable ${ttKey} (${duration.toFixed(2)}s)`,
  )
}

function buildClipFromWalkthrough(startSec: number, spanSec: number, targetDur: number, outClip: string) {
  const ptsFactor = (targetDur / spanSec).toFixed(4)
  runFfmpeg(
    [
      '-ss',
      String(startSec),
      '-t',
      String(spanSec),
      '-i',
      SOURCE_WALKTHROUGH,
      '-an',
      '-vf',
      `setpts=${ptsFactor}*PTS,fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=#0b1120,format=yuv420p`,
      '-t',
      targetDur.toFixed(3),
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-r',
      String(FPS),
      outClip,
    ],
    `Slice live Pascal clip (${startSec}s+${spanSec}s -> ${targetDur.toFixed(2)}s)`,
  )
}

function buildClipFromStill(stillPath: string, duration: number, outClip: string, zoom = true) {
  const vf = zoom
    ? `scale=1440:810,zoompan=z='min(zoom+0.0004,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${Math.ceil(duration * FPS)}:s=${W}x${H}:fps=${FPS},format=yuv420p`
    : `scale=${W}:${H},format=yuv420p`
  runFfmpeg(
    [
      '-loop',
      '1',
      '-i',
      stillPath,
      '-t',
      duration.toFixed(3),
      '-vf',
      vf,
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-r',
      String(FPS),
      outClip,
    ],
    `Encode still ${path.basename(stillPath)} (${duration.toFixed(2)}s)`,
  )
}

const finalBeatClips: string[] = []

// Beat 1: Live Pascal Auto-Furnishing (Ch3 t=62..98s sped smoothly to match audio)
{
  const b = beatAudios[0]
  const raw = path.join(CLIPS_DIR, `${b.id}_raw.mp4`)
  const mux = path.join(CLIPS_DIR, `${b.id}_mux.mp4`)
  buildClipFromWalkthrough(62, 36, b.duration, raw)
  runFfmpeg(['-i', raw, '-i', b.procPath, '-c:v', 'copy', '-c:a', 'copy', '-shortest', mux], `Mux ${b.id}`)
  finalBeatClips.push(mux)
}

// Beat 2: 6-Up CAD Turntable (65%) + 86-Model Contact Sheet zoom (35%)
{
  const b = beatAudios[1]
  const d1 = b.duration * 0.65
  const d2 = b.duration - d1
  const p1 = path.join(CLIPS_DIR, `${b.id}_p1.mp4`)
  const p2 = path.join(CLIPS_DIR, `${b.id}_p2.mp4`)
  const raw = path.join(CLIPS_DIR, `${b.id}_raw.mp4`)
  const mux = path.join(CLIPS_DIR, `${b.id}_mux.mp4`)
  buildClipFromTurntable('tt_cad', d1, p1)
  buildClipFromStill(CONTACT_SHEET, d2, p2, true)
  const listPath = path.join(CLIPS_DIR, `${b.id}_list.txt`)
  fs.writeFileSync(listPath, `file '${p1}'\nfile '${p2}'\n`)
  runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', raw], `Concat ${b.id}`)
  runFfmpeg(['-i', raw, '-i', b.procPath, '-c:v', 'copy', '-c:a', 'copy', '-shortest', mux], `Mux ${b.id}`)
  finalBeatClips.push(mux)
}

// Beat 3: Live Pascal Landscaping (45%) + 6-Up Botanicals & Patio Turntable (55%)
{
  const b = beatAudios[2]
  const d1 = b.duration * 0.45
  const d2 = b.duration - d1
  const p1 = path.join(CLIPS_DIR, `${b.id}_p1.mp4`)
  const p2 = path.join(CLIPS_DIR, `${b.id}_p2.mp4`)
  const raw = path.join(CLIPS_DIR, `${b.id}_raw.mp4`)
  const mux = path.join(CLIPS_DIR, `${b.id}_mux.mp4`)
  buildClipFromWalkthrough(102, 18, d1, p1)
  buildClipFromTurntable('tt_botanicals', d2, p2)
  const listPath = path.join(CLIPS_DIR, `${b.id}_list.txt`)
  fs.writeFileSync(listPath, `file '${p1}'\nfile '${p2}'\n`)
  runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', raw], `Concat ${b.id}`)
  runFfmpeg(['-i', raw, '-i', b.procPath, '-c:v', 'copy', '-c:a', 'copy', '-shortest', mux], `Mux ${b.id}`)
  finalBeatClips.push(mux)
}

// Beat 4: Live Pascal NEC Auto-Wiring (50%) + 6-Up HVAC Grates & Luminaires Turntable (50%)
{
  const b = beatAudios[3]
  const d1 = b.duration * 0.5
  const d2 = b.duration - d1
  const p1 = path.join(CLIPS_DIR, `${b.id}_p1.mp4`)
  const p2 = path.join(CLIPS_DIR, `${b.id}_p2.mp4`)
  const raw = path.join(CLIPS_DIR, `${b.id}_raw.mp4`)
  const mux = path.join(CLIPS_DIR, `${b.id}_mux.mp4`)
  buildClipFromWalkthrough(123, 18, d1, p1)
  buildClipFromTurntable('tt_interop', d2, p2)
  const listPath = path.join(CLIPS_DIR, `${b.id}_list.txt`)
  fs.writeFileSync(listPath, `file '${p1}'\nfile '${p2}'\n`)
  runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', raw], `Concat ${b.id}`)
  runFfmpeg(['-i', raw, '-i', b.procPath, '-c:v', 'copy', '-c:a', 'copy', '-shortest', mux], `Mux ${b.id}`)
  finalBeatClips.push(mux)
}

// Beat 5: v0.2.0 Architecture Dashboard
{
  const b = beatAudios[4]
  const raw = path.join(CLIPS_DIR, `${b.id}_raw.mp4`)
  const mux = path.join(CLIPS_DIR, `${b.id}_mux.mp4`)
  buildClipFromStill(STILL_DASHBOARD, b.duration, raw, false)
  runFfmpeg(['-i', raw, '-i', b.procPath, '-c:v', 'copy', '-c:a', 'copy', '-shortest', mux], `Mux ${b.id}`)
  finalBeatClips.push(mux)
}

// Beat 6: MIT Outro
{
  const b = beatAudios[5]
  const raw = path.join(CLIPS_DIR, `${b.id}_raw.mp4`)
  const mux = path.join(CLIPS_DIR, `${b.id}_mux.mp4`)
  buildClipFromStill(STILL_OUTRO, b.duration, raw, false)
  runFfmpeg(['-i', raw, '-i', b.procPath, '-c:v', 'copy', '-c:a', 'copy', '-shortest', mux], `Mux ${b.id}`)
  finalBeatClips.push(mux)
}

// 6. Final concat -> assets/pascal-furnishings-x-launch.mp4
const masterList = path.join(CLIPS_DIR, 'master.txt')
fs.writeFileSync(masterList, finalBeatClips.map((p) => `file '${p}'`).join('\n') + '\n')
runFfmpeg(
  [
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    masterList,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    OUT_MP4,
  ],
  `Assemble final X Launch MP4 (${OUT_MP4})`,
)

// 7. Build crisp 12s looping showcase GIF (Beat 1 + Beat 2 + Beat 3 + Beat 4 highlights)
const gifParts = [
  { src: finalBeatClips[0], start: 2, dur: 3 },
  { src: finalBeatClips[1], start: 0.5, dur: 3 },
  { src: finalBeatClips[2], start: 3.5, dur: 3 },
  { src: finalBeatClips[3], start: 0.5, dur: 3 },
]
const gifClips: string[] = []
gifParts.forEach((gp, idx) => {
  const out = path.join(CLIPS_DIR, `gif_part_${idx}.mp4`)
  runFfmpeg(
    ['-ss', String(gp.start), '-t', String(gp.dur), '-i', gp.src, '-an', '-c:v', 'libx264', '-crf', '18', out],
    `Slice GIF part ${idx + 1}`,
  )
  gifClips.push(out)
})
const gifList = path.join(CLIPS_DIR, 'gif_list.txt')
fs.writeFileSync(gifList, gifClips.map((p) => `file '${p}'`).join('\n') + '\n')
const gifRaw = path.join(CLIPS_DIR, 'gif_raw.mp4')
runFfmpeg(['-f', 'concat', '-safe', '0', '-i', gifList, '-c', 'copy', gifRaw], 'Concat GIF source')
runFfmpeg(
  [
    '-i',
    gifRaw,
    '-vf',
    'fps=10,scale=800:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer',
    OUT_GIF,
  ],
  `Render showcase GIF (${OUT_GIF})`,
)

if (COPY_DIR && fs.existsSync(COPY_DIR)) {
  fs.copyFileSync(OUT_MP4, path.join(COPY_DIR, 'pascal-plugin-furnishings-x-launch.mp4'))
  fs.copyFileSync(OUT_SOCIAL, path.join(COPY_DIR, 'pascal-plugin-furnishings-social-preview.png'))
  console.log(`[COPY] Exported launch MP4 + social preview to ${COPY_DIR}`)
}

const totalSec = probeDuration(OUT_MP4)
const mp4Mb = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2)
const gifMb = (fs.statSync(OUT_GIF).size / (1024 * 1024)).toFixed(2)
console.log(`[DONE] MP4=${totalSec.toFixed(1)}s (${mp4Mb} MB), GIF=${gifMb} MB, Social=${OUT_SOCIAL}`)

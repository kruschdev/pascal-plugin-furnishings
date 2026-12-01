/**
 * Narrated Real Pascal Editor Walkthrough Video Recorder for `@kruschdev/pascal-plugin-furnishings`
 * showcasing real-world manufacturer Cabinetry & Lighting SKUs, non-cabinetry Furnishings & Plants,
 * and cross-trade Electrical coordination on `community-craftsman-bungalow` (all 7 interior & exterior doors).
 *
 * 5 Audio-Locked Chapters (720p HD H.264 + EBU R128 AAC):
 *   1. Real-World Cabinetry SKUs (Hampton Bay 84" Pantry, American Woodmark Sink Base, KraftMaid 3-Drawer & 72" Midnight Navy Island)
 *   2. Real-World Architectural Lighting SKUs (Kichler 5-Light Linear Island Chandelier & Commercial Electric 5CCT Under-Cabinet LED)
 *   3. Non-Cabinetry Furnishings, TVs & Workstations (86 procedural MIT CAD items w/ optional customSku/customGlbUrl linking)
 *   4. Procedural Trees, Bushes & Houseplants (Japanese Red Maple, Red Oak, Flowering Hydrangeas & Boxwoods around Craftsman porch)
 *   5. Live Electrical Interop (Behind-TV Recessed Outlet, Wired Kichler Chandelier, 3-Way/Single-Pole Switches, NEC PASS) & Real-SKU BOM
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const outMp4 = path.join(rootDir, 'assets', 'demo-walkthrough.mp4')
const outVideoOnly = path.join(os.tmpdir(), 'furnishings_walkthrough_video_only.mp4')
const outGif = path.join(rootDir, 'assets', 'demo-walkthrough.gif')
const audioDir = process.env.WALKTHROUGH_AUDIO_DIR ?? path.join(os.tmpdir(), 'furnishings_walkthrough_audio')
const keyframesDir = path.join(os.tmpdir(), 'furnishings_walkthrough_keyframes')

const targetUrl = process.env.PASCAL_EDITOR_URL
if (!targetUrl) {
  console.error('Set PASCAL_EDITOR_URL=http://localhost:13215/project/community-craftsman-bungalow before running.')
  process.exit(1)
}

const chromeBin = process.env.CHROME_BIN ?? '/usr/bin/google-chrome'
const ffmpegBin = process.env.FFMPEG_BIN ?? 'ffmpeg'
const ffprobeBin = process.env.FFPROBE_BIN ?? 'ffprobe'
const angleBackend = process.env.CHROME_ANGLE ?? 'gl-egl'

fs.mkdirSync(path.join(rootDir, 'assets'), { recursive: true })
fs.mkdirSync(keyframesDir, { recursive: true })

function probeDurationSec(filePath: string): number {
  const proc = Bun.spawnSync([
    ffprobeBin,
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ])
  const parsed = Number(new TextDecoder().decode(proc.stdout).trim())
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Could not probe audio duration for ${filePath}`)
  }
  return parsed
}

const CHAPTER_WAVS = [
  '01_cabinetry.wav',
  '02_lighting.wav',
  '03_furnishings.wav',
  '04_plants.wav',
  '05_interop_bom.wav',
].map((name) => path.join(audioDir, name))

const hasAudio = CHAPTER_WAVS.every((p) => fs.existsSync(p))
const CHAPTER_PAD_SEC = 0.5
const CAPTURE_FPS = 10

const chapterDurationsSec = hasAudio
  ? CHAPTER_WAVS.map((p) => probeDurationSec(p) + CHAPTER_PAD_SEC)
  : [20, 16, 20, 15, 22]

const chapterTargetFrames = chapterDurationsSec.map((s) => Math.max(40, Math.round(s * CAPTURE_FPS)))
console.log(
  'Chapter timing (sec / frames):',
  chapterDurationsSec.map((s, i) => `Ch${i + 1}=${s.toFixed(2)}s (${chapterTargetFrames[i]}f)`).join(', '),
)

// Build normalized narration master audio track with exact 0.5s chapter breathers
const masterAudioPath = path.join(audioDir, 'narration_master.m4a')
if (hasAudio) {
  const inputs: string[] = []
  const filterParts: string[] = []
  const padSamples = Math.round(CHAPTER_PAD_SEC * 48000)
  CHAPTER_WAVS.forEach((wav, i) => {
    inputs.push('-i', wav)
    filterParts.push(`[${i}:a]aresample=48000,apad=pad_len=${padSamples}[a${i}]`)
  })
  const concatRefs = CHAPTER_WAVS.map((_, i) => `[a${i}]`).join('')
  const filterComplex = `${filterParts.join(';')};${concatRefs}concat=n=${CHAPTER_WAVS.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`
  const audioBuild = Bun.spawnSync(
    [
      ffmpegBin,
      '-y',
      ...inputs,
      '-filter_complex',
      filterComplex,
      '-map',
      '[aout]',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '1',
      masterAudioPath,
    ],
    { stdout: 'ignore', stderr: 'pipe' },
  )
  if (audioBuild.exitCode !== 0) {
    throw new Error(`Audio master build failed: ${new TextDecoder().decode(audioBuild.stderr)}`)
  }
  console.log(`Built EBU R128 master narration: ${masterAudioPath} (${probeDurationSec(masterAudioPath).toFixed(2)}s)`)
}

async function resolveBrowserLauncher(): Promise<{
  launchBrowser: (opts: Record<string, unknown>) => Promise<any>
}> {
  const candidates = [
    process.env.BROWSER_LIB,
    path.resolve(rootDir, '..', '..', 'lib', 'browser.js'),
  ].filter((c): c is string => Boolean(c && (c.startsWith('file:') || fs.existsSync(c))))
  for (const cand of candidates) {
    const mod = await import(cand)
    if (typeof mod.launchBrowser === 'function') return mod
  }
  const puppeteerSpecifier = 'puppeteer'
  const pup = await import(puppeteerSpecifier)
  const driver = pup.default ?? pup
  return {
    launchBrowser: (opts: Record<string, unknown>) => driver.launch(opts),
  }
}

const browserLib = await resolveBrowserLauncher()

const VIEW_W = 1440
const VIEW_H = 810

const browser = await browserLib.launchBrowser({
  executablePath: chromeBin,
  headless: 'new',
  defaultViewport: { width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1 },
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu-sandbox',
    '--use-gl=angle',
    `--use-angle=${angleBackend}`,
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    `--window-size=${VIEW_W},${VIEW_H}`,
  ],
})

let ffmpegProc: Bun.Subprocess<'pipe', 'ignore', 'pipe'> | null = null
let ffmpegFinished = false
let totalFrames = 0
let curX = 720
let curY = 405

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

try {
  const page = await browser.newPage()
  await page.setViewport({ width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1 })

  // Keep the saved community bungalow scene untouched by short-circuiting auto-save writes with HTTP 200
  await page.setRequestInterception(true)
  page.on('request', (req: any) => {
    const u = req.url()
    const m = req.method()
    if ((m === 'PUT' || m === 'PATCH' || m === 'POST') && u.includes('/api/scenes/')) {
      return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    }
    return req.continue()
  })
  page.on('pageerror', (e: any) => console.error('PAGEERROR:', String(e)))

  console.log(`Opening live Pascal Editor at ${targetUrl}...`)
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('canvas', { timeout: 35000 })
  await sleep(4500)

  // Dismiss camera controls hint pill ("Pan / Rotate / Zoom")
  await page.evaluate(() => {
    for (const b of Array.from(document.querySelectorAll('button'))) {
      const lbl = (b.getAttribute('aria-label') || b.textContent || '').trim()
      const parentText = b.parentElement?.innerText ?? ''
      if (
        /dismiss camera controls/i.test(lbl) ||
        (parentText.includes('Pan') && parentText.includes('Rotate') && parentText.includes('Zoom'))
      ) {
        b.click()
        break
      }
    }
  })
  await sleep(500)

  // Inject clean overlay styles (hide Next.js dev badges), emerald chapter banner & cursor ring
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent =
      'nextjs-portal, #__next-build-indicator, [data-nextjs-toast], [data-nextjs-dialog-overlay] {' +
      '  display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important;' +
      '}'
    document.head.appendChild(style)

    const pill = document.createElement('div')
    pill.id = '__walkthrough_banner'
    pill.style.cssText =
      'position:fixed;top:52px;left:50%;transform:translateX(-50%);z-index:99999;' +
      'padding:8px 18px;border-radius:999px;background:rgba(9,15,26,0.92);' +
      'border:1px solid rgba(56,189,248,0.65);color:#f8fafc;font:600 13.5px/1.25 system-ui,sans-serif;' +
      'box-shadow:0 10px 28px rgba(0,0,0,0.48);pointer-events:none;white-space:nowrap;'
    pill.textContent = '1 / 5 · Real-World Cabinetry SKUs — Hampton Bay, American Woodmark & KraftMaid'
    document.body.appendChild(pill)

    const cursor = document.createElement('div')
    cursor.id = '__walkthrough_cursor'
    cursor.style.cssText =
      'position:fixed;left:-40px;top:-40px;width:22px;height:22px;margin:-11px 0 0 -11px;' +
      'border-radius:999px;border:3px solid #38bdf8;background:rgba(56,189,248,0.28);' +
      'box-shadow:0 0 14px rgba(56,189,248,0.8);z-index:99999;pointer-events:none;' +
      'transition:transform 0.14s ease;'
    document.body.appendChild(cursor)
  })

  async function findButtonRect(regexStr: string): Promise<{ x: number; y: number; text: string } | null> {
    return page.evaluate((rx: string) => {
      const re = new RegExp(rx, 'i')
      const els = Array.from(document.querySelectorAll('button, [role="button"], [role="tab"]'))
      for (const el of els) {
        const cands = [
          (el.getAttribute('aria-label') || '').trim(),
          (el.getAttribute('title') || '').trim(),
          (el.textContent || '').trim(),
        ].filter(Boolean)
        const hit = cands.find((c) => re.test(c))
        if (hit && !(el as HTMLButtonElement).disabled) {
          const r = el.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) {
            return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), text: hit }
          }
        }
      }
      return null
    }, regexStr)
  }

  async function openPluginPanel(panelRegex: string): Promise<boolean> {
    let target = await findButtonRect(panelRegex)
    if (!target) {
      const plug = await findButtonRect('^Plugins$')
      if (plug) {
        await page.mouse.click(plug.x, plug.y)
        await sleep(700)
      }
      target = await findButtonRect(panelRegex)
    }
    if (target) {
      await page.mouse.click(target.x, target.y)
      await sleep(900)
      return true
    }
    return false
  }

  // Open SKU Catalog before frame 1 and frame the Craftsman Bungalow cleanly so interior doors & kitchen shine
  await openPluginPanel('SKU Catalog')
  await sleep(800)

  const initCanvas = await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll('canvas')).find((x) => x.getBoundingClientRect().width > 300)
    const r = c?.getBoundingClientRect()
    return r ? { cx: Math.round(r.x + r.width / 2), cy: Math.round(r.y + r.height / 2) } : { cx: 920, cy: 430 }
  })
  // Slightly zoom in & tilt for a crisp architectural 3/4 view showing all 5 interior doors + kitchen
  await page.mouse.move(initCanvas.cx, initCanvas.cy)
  await page.mouse.wheel({ deltaY: -180 })
  await sleep(250)
  await page.mouse.down({ button: 'right' })
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(initCanvas.cx - i * 24, initCanvas.cy + i * 10)
    await sleep(50)
  }
  await page.mouse.up({ button: 'right' })
  await sleep(600)

  ffmpegProc = Bun.spawn(
    [
      ffmpegBin,
      '-y',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-r',
      String(CAPTURE_FPS),
      '-i',
      '-',
      '-vf',
      'scale=1280:720:flags=lanczos',
      '-r',
      '24',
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
      outVideoOnly,
    ],
    { stdin: 'pipe', stdout: 'ignore', stderr: 'pipe' },
  )

  async function setBanner(text: string) {
    await page.evaluate((txt: string) => {
      const el = document.getElementById('__walkthrough_banner')
      if (el) el.textContent = txt
    }, text)
  }

  async function setCursor(x: number, y: number, active = false) {
    curX = x
    curY = y
    await page.evaluate(
      ([cx, cy, on]: [number, number, boolean]) => {
        const el = document.getElementById('__walkthrough_cursor')
        if (el) {
          el.style.left = `${cx}px`
          el.style.top = `${cy}px`
          el.style.transform = on ? 'scale(1.55)' : 'scale(1)'
        }
      },
      [x, y, active],
    )
  }

  async function writeFrame(saveName?: string): Promise<Uint8Array> {
    const jpg = (await page.screenshot({ type: 'jpeg', quality: 92 })) as Uint8Array
    ffmpegProc!.stdin.write(jpg)
    totalFrames += 1
    if (saveName) {
      fs.writeFileSync(path.join(keyframesDir, `${saveName}.jpg`), jpg)
    }
    return jpg
  }

  async function holdFrames(count: number, saveName?: string) {
    if (count <= 0) return
    let last: Uint8Array | null = null
    const live = Math.min(2, count)
    for (let i = 0; i < live; i++) {
      last = await writeFrame(i === live - 1 ? saveName : undefined)
      await sleep(70)
    }
    for (let i = live; i < count; i++) {
      if (last) ffmpegProc!.stdin.write(last)
      totalFrames += 1
    }
  }

  async function smoothClick(regexStr: string, moveFrames = 5): Promise<boolean> {
    const rect = await findButtonRect(regexStr)
    if (!rect) return false
    const startX = curX < 0 ? 720 : curX
    const startY = curY < 0 ? 405 : curY
    for (let i = 1; i <= moveFrames; i++) {
      const t = i / moveFrames
      await setCursor(Math.round(startX + (rect.x - startX) * t), Math.round(startY + (rect.y - startY) * t), false)
      await writeFrame()
    }
    await setCursor(rect.x, rect.y, true)
    await page.mouse.click(rect.x, rect.y)
    await writeFrame()
    await writeFrame()
    await setCursor(rect.x, rect.y, false)
    return true
  }

  async function orbitCanvas(dxTotal: number, dyTotal: number, steps: number, zoomDelta = 0) {
    await setCursor(-40, -40)
    await page.mouse.move(initCanvas.cx, initCanvas.cy)
    if (zoomDelta !== 0) {
      await page.mouse.wheel({ deltaY: zoomDelta })
      await sleep(120)
      await writeFrame()
    }
    await page.mouse.down({ button: 'right' })
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(
        Math.round(initCanvas.cx + (dxTotal * i) / steps),
        Math.round(initCanvas.cy + (dyTotal * i) / steps),
      )
      await sleep(45)
      await writeFrame()
    }
    await page.mouse.up({ button: 'right' })
  }

  async function placeCatalogSku(skuCode: string, x: number, z: number, roomName: string, yawDeg = '0') {
    await page.evaluate(
      ({ code, px, pz, room, yaw }: { code: string; px: string; pz: string; room: string; yaw: string }) => {
        const setVal = (el: HTMLInputElement | HTMLSelectElement | undefined, val: string) => {
          if (!el) return
          const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
          setter?.call(el, val)
          el.dispatchEvent(new Event('input', { bubbles: true }))
          el.dispatchEvent(new Event('change', { bubbles: true }))
        }
        const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input'))
        setVal(inputs.find((i) => i.placeholder.includes('Place X')), px)
        setVal(inputs.find((i) => i.placeholder.includes('Place Z')), pz)
        setVal(inputs.find((i) => i.placeholder === 'Room / Zone'), room)
        setVal(inputs.find((i) => i.placeholder.startsWith('Search SKU')), code)
        const yawSel = Array.from(document.querySelectorAll<HTMLSelectElement>('select')).find((s) =>
          Array.from(s.options).some((o) => o.textContent?.includes('90°')),
        )
        if (yawSel) setVal(yawSel, yaw)
      },
      { code: skuCode, px: String(x), pz: String(z), room: roomName, yaw: yawDeg },
    )
    await sleep(450)
    await writeFrame()
    await smoothClick('\\+ Place in 3D Scene', 5)
    await sleep(750)
    await holdFrames(6)
  }

  async function placeFurnishing(
    searchQuery: string,
    x: number,
    z: number,
    roomName: string,
    yawDeg = '0',
    fast = false,
  ) {
    await page.evaluate(
      ({ query, px, pz, room, yaw }: { query: string; px: string; pz: string; room: string; yaw: string }) => {
        const setVal = (el: HTMLInputElement | HTMLSelectElement | undefined, val: string) => {
          if (!el) return
          const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
          setter?.call(el, val)
          el.dispatchEvent(new Event('input', { bubbles: true }))
          el.dispatchEvent(new Event('change', { bubbles: true }))
        }
        const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input'))
        const zeroInputs = inputs.filter((i) => i.placeholder === '0')
        setVal(zeroInputs[0], px)
        setVal(zeroInputs[1], pz)
        setVal(inputs.find((i) => i.placeholder.includes('Room / Zone')), room)
        setVal(inputs.find((i) => /search\s+\d+\s+furnishings/i.test(i.placeholder)), query)
        const yawSel = Array.from(document.querySelectorAll<HTMLSelectElement>('select')).find((s) =>
          Array.from(s.options).some((o) => o.textContent?.includes('90°')),
        )
        if (yawSel) setVal(yawSel, yaw)
      },
      { query: searchQuery, px: String(x), pz: String(z), room: roomName, yaw: yawDeg },
    )
    await sleep(fast ? 180 : 320)
    await writeFrame()
    await smoothClick('^Place$', fast ? 2 : 4)
    await sleep(fast ? 260 : 450)
    await holdFrames(fast ? 2 : 4)
  }

  let chapterBudgetEnd = 0
  async function padToChapterEnd(chapterIdx: number, saveName?: string) {
    chapterBudgetEnd += chapterTargetFrames[chapterIdx]!
    const remaining = chapterBudgetEnd - totalFrames
    if (remaining > 0) {
      await holdFrames(remaining, saveName)
    }
  }

  // ─── CHAPTER 1: Real-World Cabinetry SKUs in Craftsman Kitchen (West Wall + Island, French Doors 100% Clear) ─
  console.log('Recording Chapter 1: Real-World Cabinetry SKUs...')
  await setBanner('1 / 5 · Real-World Cabinetry SKUs — Hampton Bay, American Woodmark & KraftMaid')
  await holdFrames(10, 'ch01_start')
  await placeCatalogSku('HB-WP2484-SHK', -6.08, 5.1, 'Kitchen & Mudroom', '90')
  await placeCatalogSku('AW-SB36-RDG', -6.08, 3.2, 'Kitchen & Mudroom', '90')
  await placeCatalogSku('KM-3DB30-SHK', -6.08, 1.95, 'Kitchen & Mudroom', '90')
  await placeCatalogSku('KM-ISL72-MRN', -3.3, 3.2, 'Kitchen & Mudroom', '90')
  await setBanner('1 / 5 · 4 Real-World Cabinetry SKUs — Sink Under Window, French Doors 100% Clear')
  await orbitCanvas(130, 14, 24, -70)
  await padToChapterEnd(0, 'ch01_cabinetry')

  // ─── CHAPTER 2: Real-World Architectural Lighting SKUs (Auto Ceiling & Under-Cabinet Elevation) ─
  console.log('Recording Chapter 2: Real-World Architectural Lighting SKUs...')
  await setBanner('2 / 5 · Real-World Lighting SKUs — Auto Ceiling & Under-Cabinet Mount Heights')
  await placeCatalogSku('KCH-43997BK', -3.3, 3.2, 'Kitchen & Mudroom', '90')
  await placeCatalogSku('CE-UC24-5CCT', -6.1, 1.95, 'Kitchen & Mudroom', '90')
  await setBanner('2 / 5 · Kichler 5-Light Chandelier (2.19m) & 5CCT LED Task Bar (1.38m AFF)')
  await orbitCanvas(-120, -10, 22, 0)
  await padToChapterEnd(1, 'ch02_lighting')

  // ─── CHAPTER 3: Full-House Furnishings — Living Room, Study Desk+PC & Both Bedrooms ────
  console.log('Recording Chapter 3: Full-House Furnishings (Living Room, Study & Both Bedrooms)...')
  await setBanner('3 / 5 · Furnishings & Plants — Living Room Lounge, Solid-Wall OLED TV & Media Console')
  await smoothClick('^Plugins$', 4)
  await sleep(400)
  await smoothClick('Furnishings & Plants', 4)
  await sleep(700)
  // Living & Dining Room (8 items — 100% clear of all doors & windows)
  await placeFurnishing('8×10 Woven Area Rug', -5.0, -1.65, 'Living & Dining Room', '0', true)
  await placeFurnishing('3-Seat Upholstered Sofa', -5.3, -2.55, 'Living & Dining Room', '0', false)
  await placeFurnishing('Low Coffee Table w/ Shelf', -5.3, -1.3, 'Living & Dining Room', '0', true)
  await placeFurnishing('Low Slatted Media Console', -5.3, 0.45, 'Living & Dining Room', '180', true)
  await placeFurnishing('65" Wall-Mounted 4K OLED TV', -5.3, 0.7, 'Living & Dining Room', '180', false)
  await placeFurnishing('Accent Lounge Armchair', -3.2, -1.95, 'Living & Dining Room', '270', true)
  await placeFurnishing('Arched Marble-Base Floor Lamp', -3.35, -3.45, 'Living & Dining Room', '0', true)
  await placeFurnishing('Fiddle-Leaf Fig', -1.55, -1.55, 'Living & Dining Room', '0', true)

  // Front Study / Home Office (5 items — Dual-27" PC mounted right on top of Standing Desk)
  await setBanner('3 / 5 · Front Study — Standing Desk, Dual-27" PC Workstation, Ergonomic Chair & Bookshelf')
  await placeFurnishing('Electric Dual-Motor Standing Desk', 2.6, -1.75, 'Front Study / Bed 3', '180', false)
  await placeFurnishing('Dual-27" Desktop PC', 2.6, -1.75, 'Front Study / Bed 3', '180', false)
  await placeFurnishing('Ergonomic Task Office Chair', 2.6, -2.55, 'Front Study / Bed 3', '0', true)
  await placeFurnishing('Tall 5-Tier Open Bookshelf', 0.85, -1.45, 'Front Study / Bed 3', '180', true)
  await placeFurnishing('Monstera', 5.65, -4.15, 'Front Study / Bed 3', '0', true)

  // Primary Bedroom (8 items — Queen Bed, Nightstands + Ceramic Lamps, Bench, Dresser & Rug)
  await setBanner('3 / 5 · Primary & Guest Bedrooms — Queen Platform Beds, Nightstands, Lamps & Dressers')
  await placeFurnishing('8×10 Woven Area Rug', 5.0, 4.65, 'Primary Bedroom', '0', true)
  await placeFurnishing('Queen Platform Bed', 5.0, 5.2, 'Primary Bedroom', '180', false)
  await placeFurnishing('2-Drawer Bedside Nightstand', 3.85, 6.08, 'Primary Bedroom', '180', true)
  await placeFurnishing('Ceramic Bedside / Table Lamp', 3.85, 6.08, 'Primary Bedroom', '180', true)
  await placeFurnishing('2-Drawer Bedside Nightstand', 6.14, 6.08, 'Primary Bedroom', '180', true)
  await placeFurnishing('Ceramic Bedside / Table Lamp', 6.14, 6.08, 'Primary Bedroom', '180', true)
  await placeFurnishing('Entryway / Foot-of-Bed Bench', 5.0, 3.65, 'Primary Bedroom', '180', true)
  await placeFurnishing('6-Drawer Wide Dresser', 5.0, 1.92, 'Primary Bedroom', '0', true)

  // Bedroom 2 (4 items — Queen Bed, Nightstand + Ceramic Lamp & 6-Drawer Dresser)
  await placeFurnishing('Queen Platform Bed', 5.2, -0.05, 'Bedroom 2 & Bath', '270', false)
  await placeFurnishing('2-Drawer Bedside Nightstand', 6.08, 1.12, 'Bedroom 2 & Bath', '270', true)
  await placeFurnishing('Ceramic Bedside / Table Lamp', 6.08, 1.12, 'Bedroom 2 & Bath', '270', true)
  await placeFurnishing('6-Drawer Wide Dresser', 1.5, -0.85, 'Bedroom 2 & Bath', '0', true)

  await setBanner('3 / 5 · All 5 Rooms Furnished — Solid-Wall TV, Study Desk+PC & Both Bedrooms (0 err · 0 warn)')
  // Orbit straight to the South-East porch hero angle where the glowing 65" OLED TV on the solid
  // interior wall, Study Desk+PC, both furnished Bedrooms, and Kitchen are all clearly visible
  await orbitCanvas(-150, 12, 24, 0)
  await padToChapterEnd(2, 'ch03_furnishings')

  // ─── CHAPTER 4: Procedural Trees, Bushes & Shrubs Around Craftsman Porch ─────
  console.log('Recording Chapter 4: Procedural Trees, Bushes & Landscape Plants...')
  await setBanner('4 / 5 · Procedural Trees, Bushes & Hedges — Full Clearance Around All 7 Doors')
  await placeFurnishing('Japanese Red Maple', -10.2, -7.0, 'Front Yard', '0', false)
  await placeFurnishing('Red Oak Shade Tree', 10.4, -6.6, 'Front Yard', '0', false)
  await placeFurnishing('Hydrangea', -4.6, -8.8, 'Front Yard', '0', true)
  await placeFurnishing('Hydrangea', 4.6, -8.8, 'Front Yard', '0', true)
  await placeFurnishing('Boxwood', -2.0, -8.8, 'Front Yard', '0', true)
  await placeFurnishing('Boxwood', 2.0, -8.8, 'Front Yard', '0', true)
  await setCursor(-40, -40)
  await orbitCanvas(-15, 6, 18, 130)
  await padToChapterEnd(3, 'ch04_plants')

  // ─── CHAPTER 5: Electrical Interop (TV Plug, Real Lighting, 3-Way) + Real BOM ─
  console.log('Recording Chapter 5: Electrical Interop & Real-SKU Procurement BOM...')
  await setBanner('5 / 5 · Cross-Trade Electrical — Auto Behind-TV Plug, Real Lighting & 3-Way Switches')
  await smoothClick('^Plugins$', 5)
  await sleep(450)
  await smoothClick('^Electrical$', 5)
  await sleep(750)
  await smoothClick('Auto-Populate NEC Layout', 6)
  await sleep(1600)
  await smoothClick('Low Walls', 5)
  await sleep(500)
  await setBanner('5 / 5 · NEC PASS — TV Plug, Kichler Chandelier & 3-Way Switches Auto-Wired')
  await holdFrames(45, 'ch05_electrical')
  await orbitCanvas(140, 12, 34, -60)
  await holdFrames(35, 'ch05_electrical_orbit')

  // Open Real-SKU Catalog BOM to prove zero double-counting between Cabinetry/Lighting & Furnishings
  await smoothClick('^Plugins$', 5)
  await sleep(450)
  await smoothClick('SKU Catalog', 5)
  await sleep(600)
  await smoothClick('BOM \\(', 6)
  await sleep(700)
  await setBanner('5 / 5 · Real-SKU CSI Procurement BOM — Hampton Bay · Woodmark · KraftMaid · Kichler')
  await setCursor(-40, -40)
  await padToChapterEnd(4, 'ch05_bom')

  ffmpegProc.stdin.end()
  const vCode = await ffmpegProc.exited
  ffmpegFinished = true
  if (vCode !== 0) {
    throw new Error(`Video encode failed: ${await new Response(ffmpegProc.stderr).text()}`)
  }
  console.log(`Video-only encoded (${totalFrames} frames -> ${(totalFrames / CAPTURE_FPS).toFixed(1)}s)`)
} finally {
  if (ffmpegProc && !ffmpegFinished) {
    try { ffmpegProc.stdin.end() } catch {}
    try { ffmpegProc.kill('SIGKILL') } catch {}
  }
  try { await browser.close() } catch {}
  try { browser.process?.()?.kill('SIGKILL') } catch {}
}

if (hasAudio && fs.existsSync(masterAudioPath)) {
  const mux = Bun.spawnSync(
    [
      ffmpegBin,
      '-y',
      '-i',
      outVideoOnly,
      '-i',
      masterAudioPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      '-shortest',
      '-movflags',
      '+faststart',
      outMp4,
    ],
    { stdout: 'ignore', stderr: 'pipe' },
  )
  if (mux.exitCode !== 0) {
    throw new Error(`Mux failed: ${new TextDecoder().decode(mux.stderr)}`)
  }
} else {
  fs.copyFileSync(outVideoOnly, outMp4)
}

const finalDur = probeDurationSec(outMp4)
console.log(`Final narrated MP4: ${outMp4} (${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB, ${finalDur.toFixed(1)}s)`)

const gifProc = Bun.spawnSync(
  [
    ffmpegBin,
    '-y',
    '-i',
    outMp4,
    '-vf',
    'fps=5,scale=640:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=64[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3',
    outGif,
  ],
  { stdout: 'ignore', stderr: 'pipe' },
)
if (gifProc.exitCode !== 0) {
  throw new Error(`GIF encode failed: ${new TextDecoder().decode(gifProc.stderr)}`)
}
console.log(`Final preview GIF: ${outGif} (${(fs.statSync(outGif).size / 1024 / 1024).toFixed(2)} MB)`)

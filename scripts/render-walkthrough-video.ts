/**
 * Narrated Real Pascal Editor Walkthrough Video Recorder for `@kruschdev/pascal-plugin-furnishings`.
 *
 * Connects Puppeteer (hardware GL-EGL) to a live Pascal Editor host (`PASCAL_EDITOR_URL`)
 * and records an audio-locked 720p HD walkthrough across 5 chapters:
 *   1. Auto-Furnish & Exterior Landscape (5 rooms + trees, bushes, hedges, patio, 0 err / 0 warn)
 *   2. Live Seasonal Botanicals (Summer -> Autumn foliage) & 83-Item Non-Cabinetry Catalog
 *   3. Real-World Cabinetry & Lighting SKUs (678 verified B-rep GLBs: Hampton Bay Pantry + Kichler Chandelier)
 *   4. Cross-Trade Electrical Auto-Populate (TV recessed plugs, Kichler chandelier, 3-way switches, NEC PASS)
 *   5. 5-Tab FF&E, AV Power, Botanical Schedule, Audit & CSI Div 12/27/32 Priced BOM
 *
 * Encodes:
 *   - `assets/demo-walkthrough.mp4` (1280x720 H.264 + AAC EBU R128 narrated, +faststart)
 *   - `assets/demo-walkthrough.gif` (640px palette-optimized README preview)
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const outMp4 = path.join(rootDir, 'assets', 'demo-walkthrough.mp4')
const outVideoOnly = path.join(os.tmpdir(), 'furnishings_walkthrough_video_only.mp4')
const outGif = path.join(rootDir, 'assets', 'demo-walkthrough.gif')
const audioDir = process.env.WALKTHROUGH_AUDIO_DIR ?? '/tmp/furnishings_walkthrough_audio'
const keyframesDir = path.join(os.tmpdir(), 'furnishings_walkthrough_keyframes')

const targetUrl = process.env.PASCAL_EDITOR_URL
if (!targetUrl) {
  console.error('Set PASCAL_EDITOR_URL=http://localhost:13212/project/<sceneId> before running.')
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
  '01_furnish.wav',
  '02_seasons.wav',
  '03_real_skus.wav',
  '04_electrical.wav',
  '05_schedule.wav',
].map((name) => path.join(audioDir, name))

const hasAudio = CHAPTER_WAVS.every((p) => fs.existsSync(p))
const CHAPTER_PAD_SEC = 0.5
const CAPTURE_FPS = 10

const chapterDurationsSec = hasAudio
  ? CHAPTER_WAVS.map((p) => probeDurationSec(p) + CHAPTER_PAD_SEC)
  : [14, 11, 13, 13, 12]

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

const browserLib = await import(process.env.BROWSER_LIB ?? '/home/krusch/homelab/lib/browser.js')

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

  // Keep the saved community ranch scene untouched by intercepting auto-save writes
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

  // Dismiss camera controls hint pill
  await page.evaluate(() => {
    for (const b of Array.from(document.querySelectorAll('button'))) {
      const lbl = (b.getAttribute('aria-label') || b.textContent || '').trim()
      if (/dismiss camera controls/i.test(lbl)) {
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
      'border:1px solid rgba(52,211,153,0.65);color:#f8fafc;font:600 13.5px/1.25 system-ui,sans-serif;' +
      'box-shadow:0 10px 28px rgba(0,0,0,0.48);pointer-events:none;white-space:nowrap;'
    pill.textContent = '1 / 5 · Furnishings & Plants Plugin — One-Click Auto-Furnish & Landscape'
    document.body.appendChild(pill)

    const cursor = document.createElement('div')
    cursor.id = '__walkthrough_cursor'
    cursor.style.cssText =
      'position:fixed;left:-40px;top:-40px;width:22px;height:22px;margin:-11px 0 0 -11px;' +
      'border-radius:999px;border:3px solid #34d399;background:rgba(52,211,153,0.28);' +
      'box-shadow:0 0 14px rgba(52,211,153,0.8);z-index:99999;pointer-events:none;' +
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
    // Try opening Plugins tab first if panel button isn't already visible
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

  // Open Furnishings & Plants panel before frame 1 and gently frame the house
  await openPluginPanel('Furnishings & Plants')
  await sleep(900)

  const initCanvas = await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll('canvas')).find((x) => x.getBoundingClientRect().width > 300)
    const r = c?.getBoundingClientRect()
    return r ? { cx: Math.round(r.x + r.width / 2), cy: Math.round(r.y + r.height / 2) } : { cx: 920, cy: 430 }
  })

  // Start FFmpeg video encoder pipe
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

  async function smoothClick(regexStr: string, moveFrames = 6): Promise<boolean> {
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

  // Track cumulative frame budget so video stays locked 1:1 to voiceover chapters
  let chapterBudgetEnd = 0
  async function padToChapterEnd(chapterIdx: number, saveName?: string) {
    chapterBudgetEnd += chapterTargetFrames[chapterIdx]!
    const remaining = chapterBudgetEnd - totalFrames
    if (remaining > 0) {
      await holdFrames(remaining, saveName)
    }
  }

  // ─── CHAPTER 1: Auto-Furnish & Exterior Landscape ────────────────────────────
  console.log('Recording Chapter 1: Auto-Furnish & Exterior Landscape...')
  await setBanner('1 / 5 · Furnishings & Plants — One-Click Auto-Furnish & Exterior Landscape')
  await holdFrames(12, 'ch01_before')
  await smoothClick('Auto-Furnish & Plant', 8)
  await sleep(1400)
  await setCursor(-40, -40)
  await holdFrames(18, 'ch01_staged')
  await orbitCanvas(190, 22, 34, -140)
  await orbitCanvas(-90, -10, 20, 0)
  await padToChapterEnd(0, 'ch01_end')

  // ─── CHAPTER 2: Seasonal Foliage & 83-Item Non-Cabinetry Catalog ─────────────
  console.log('Recording Chapter 2: Seasonal Foliage & 83-Item Catalog...')
  await setBanner('2 / 5 · Live Seasonal Botanicals (Autumn Foliage) & 83 Procedural Non-Cabinetry Items')
  // Switch Season select from summer -> autumn
  await page.evaluate(() => {
    const selects = Array.from(document.querySelectorAll('select'))
    for (const sel of selects) {
      const opts = Array.from(sel.options).map((o) => o.value)
      if (opts.includes('autumn') && opts.includes('winter')) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
        setter?.call(sel, 'autumn')
        sel.dispatchEvent(new Event('change', { bubbles: true }))
        break
      }
    }
  })
  await sleep(300)
  await smoothClick('Auto-Furnish & Plant', 7)
  await sleep(1200)
  await setCursor(-40, -40)
  await holdFrames(16, 'ch02_autumn')
  await orbitCanvas(-150, 14, 28, 0)
  await padToChapterEnd(1, 'ch02_end')

  // ─── CHAPTER 3: Real-World Cabinetry & Lighting SKUs (678 B-Rep Models) ──────
  console.log('Recording Chapter 3: Real-World Cabinetry & Lighting SKUs (678 GLBs)...')
  await setBanner('3 / 5 · SolidCraft SKU Catalog — 678 Real-World Cabinetry & Lighting B-Rep SKUs')
  await smoothClick('^Plugins$', 5)
  await sleep(500)
  await smoothClick('SKU Catalog', 6)
  await sleep(900)
  await holdFrames(12, 'ch03_catalog')

  async function searchAndPlace(skuCode: string) {
    await page.evaluate((code: string) => {
      const inputs = Array.from(document.querySelectorAll('input'))
      for (const inp of inputs) {
        const ph = (inp.getAttribute('placeholder') || '').toLowerCase()
        if (ph.includes('sku') || ph.includes('search') || ph.includes('brand') || ph.includes('filter')) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
          setter?.call(inp, code)
          inp.dispatchEvent(new Event('input', { bubbles: true }))
          inp.dispatchEvent(new Event('change', { bubbles: true }))
          break
        }
      }
    }, skuCode)
    await sleep(550)
    await writeFrame()
    await smoothClick('\\+ Place in 3D Scene', 6)
    await sleep(900)
    await holdFrames(10)
  }

  await searchAndPlace('HB-WP2484-SHK')
  await setBanner('3 / 5 · Placed Real Hampton Bay 84" Pantry & Kichler 6-Light Chandelier (.glb)')
  await searchAndPlace('KCH-52521BK')
  await setCursor(-40, -40)
  await orbitCanvas(110, 10, 20, -60)
  await padToChapterEnd(2, 'ch03_end')

  // ─── CHAPTER 4: Automatic TV Plugs, Lighting & 3-Way Switches ────────────────
  console.log('Recording Chapter 4: Cross-Trade Electrical Auto-Populate...')
  await setBanner('4 / 5 · Automatic TV Recessed Plugs, Real Lighting SKUs & 3-Way Switches')
  await smoothClick('^Plugins$', 5)
  await sleep(500)
  await smoothClick('^Electrical$', 6)
  await sleep(900)
  await smoothClick('Auto-Populate NEC Layout', 7)
  await sleep(1600)
  await setBanner('4 / 5 · Electrical NEC PASS — 12 Circuits Auto-Routed Around Furnishings & Trades')
  await smoothClick('Low Walls', 5)
  await sleep(500)
  await setCursor(-40, -40)
  await holdFrames(16, 'ch04_electrical')
  await orbitCanvas(-140, 18, 28, -50)
  await padToChapterEnd(3, 'ch04_end')

  // ─── CHAPTER 5: 5-Tab FF&E, AV Power, Botanical Schedule & CSI BOM ───────────
  console.log('Recording Chapter 5: 5-Tab FF&E, AV Power, Botanical Schedule & CSI BOM...')
  await setBanner('5 / 5 · 5-Tab FF&E Schedule — Room Staging, AV Wattage, Botanicals, Audit & CSI BOM')
  await smoothClick('^Plugins$', 5)
  await sleep(500)
  await smoothClick('Furnishings & Plants', 6)
  await sleep(700)
  await smoothClick('Open FF&E, AV & Landscape Schedule', 7)
  await sleep(900)
  await holdFrames(16, 'ch05_rooms')

  await smoothClick('AV & Power|Electronics|Power', 5)
  await sleep(500)
  await holdFrames(18, 'ch05_av_power')

  await smoothClick('Plants|Botanical', 5)
  await sleep(500)
  await holdFrames(16, 'ch05_plants')

  await smoothClick('Audit', 5)
  await sleep(500)
  await holdFrames(16, 'ch05_audit')

  await smoothClick('BOM|CSI', 5)
  await sleep(500)
  await setCursor(-40, -40)
  await padToChapterEnd(4, 'ch05_bom')

  // Finish video encode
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

// Mux video + narration master audio -> assets/demo-walkthrough.mp4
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

// Generate 640px wide palette-optimized animated README preview GIF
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

# Pascal Plugin Furnishings (`@kruschdev/pascal-plugin-furnishings`)

[![License: MIT](https://img.shields.io/badge/License-MIT-sky.svg)](./LICENSE)
[![npm version](https://img.shields.io/npm/v/@kruschdev/pascal-plugin-furnishings?color=38bdf8)](https://www.npmjs.com/package/@kruschdev/pascal-plugin-furnishings)
[![Pascal Plugin API v1](https://img.shields.io/badge/Pascal_Plugin_API-v1-38bdf8.svg)](https://github.com/pascalorg/editor)
[![Kernel](https://img.shields.io/badge/Kernel-%40kruschdev%2Fpascal--mep--kernel-a78bfa.svg)](https://github.com/kruschdev/pascal-mep-kernel)
[![3D CAD Models](https://img.shields.io/badge/MIT_3D_CAD_Models-86_.glb-22c55e.svg)](#all-7-covered-domains-86-non-cabinetry-items)
[![Tests](https://img.shields.io/badge/Tests-82%2F82_(17%2C320_assertions)-10b981.svg)](#commands)

An open-source, MIT-licensed **FF&E, Consumer Electronics/AV/Workstations, Architectural Lighting, Soft Goods, Outdoor Living, and Procedural Botanicals & Landscape Plants** plugin for [Pascal Editor](https://github.com/pascalorg/editor).

## Walkthrough Video (Recorded Live in Pascal Editor)

![Live Pascal Editor Walkthrough: Real-World Cabinetry & Lighting SKUs, Furnishings & Plants, and Automatic Electrical Coordination on American Craftsman Bungalow](https://github.com/kruschdev/pascal-plugin-furnishings/releases/download/v0.1.0/demo-walkthrough.gif)

**[Watch Full 720p HD Narrated Walkthrough Video Recorded in Pascal Editor (`v0.1.0` Release Asset, 2m 35s)](https://github.com/kruschdev/pascal-plugin-furnishings/releases/download/v0.1.0/demo-walkthrough.mp4)**

### All 86 Procedural MIT 3D CAD Models (Zero External Server Required)

![86 Procedural Three.js CAD Models Contact Sheet for @kruschdev/pascal-plugin-furnishings](https://github.com/kruschdev/pascal-plugin-furnishings/releases/download/v0.1.0/cad-furnishings-catalog.png)

I built `@kruschdev/pascal-plugin-furnishings` (`pluginId: 'krusch:furnishings'`) on top of [`@kruschdev/pascal-mep-kernel`](https://github.com/kruschdev/pascal-mep-kernel) to furnish complete interiors and exterior landscapes with zero external server required. Every item renders immediately via a clean-room procedural Three.js CAD engine (including organic branching trees, bushes, hedges, shrubs, grasses, potted houseplants, architectural chandeliers/pendants/sconces/ceiling fans/recessed cans/track lights, OLED TVs, Dolby soundbars, floorstanding speaker arrays, dual-monitor and ultrawide desktop PCs, sofas, tables, desks, beds, rugs, lamps, and patio living), with optional `customGlbUrl` overrides per item and full binary `.glb` export (`bun run export:cad`).

**Strict Non-Cabinetry Boundary & Real-SKU Cabinetry Split:** `krusch:furnishings` explicitly excludes built-in kitchen and bath cabinetry (which belong in real manufacturer SKU catalogs such as `@kruschdev/pascal-plugin-catalog`), millwork countertops (`@kruschdev/pascal-plugin-surfaces`), and built-in MEP gear (`structural`, `plumbing`, `hvac`, `electrical`) so schedules and CSI BOMs never double-count across plugins.

**Live Electrical Coordination (`@kruschdev/pascal-plugin-electrical`):** Placing a wall-mounted OLED TV, ceiling projector, desktop PC workstation, AV rack, or hardwired architectural luminaire publishes standardized `electricalDemand` metadata so `@kruschdev/pascal-plugin-electrical` automatically provisions recessed behind-TV media outlets, 20A workstation duplexes, ceiling projector receptacles, and room-appropriate switched lighting (automatic paired 3-way switches for hallways, multi-entry rooms, and large open spaces; single-pole switches for small single-door rooms).

## All 7 Covered Domains (86 Non-Cabinetry Items)

| # | Domain | Count | Highlights | CSI Division |
|---|---|---|---|---|
| 1 | **Seating** | 12 | 3-seat sofa, L-shaped sectional, loveseat, accent armchair, power recliner, ottoman, dining chair, bar stool, ergonomic office chair, entryway bench, chaise lounge, oversized lounger | `12 51 00` / `12 52 00` |
| 2 | **Tables & Desks** | 11 | Rectangular & round dining tables, coffee table, side/end table, entryway console, electric dual-motor standing desk, executive desk, L-shaped corner desk, 2-drawer nightstand, bistro table, conference table | `12 51 00` / `12 52 00` |
| 3 | **Beds & Freestanding Storage** | 9 | King/Queen/Twin platform beds, twin bunk bed, 6-drawer dresser, 5-tier open bookshelf, slatted media console, dining credenza/sideboard, freestanding wardrobe armoire | `12 52 00` |
| 4 | **TVs, Audio & Computers** | 14 | 65"/77" wall & tabletop 4K OLED TVs, 4K laser ceiling projector, 120" projection screen, Dolby Atmos soundbar, floorstanding tower speakers, bookshelf monitors, center channel, 12" powered subwoofer, 9.2ch AV receiver rack, hi-fi turntable, dual-27" & 49" curved ultrawide desktop PC rigs, laptop + 32" dock setup | `27 41 00` |
| 5 | **Rugs, Architectural Lights, Grates & Decor** | 19 | 8×10 rectangular & 7 ft round woven area rugs, arched floor lamp, ceramic table lamp, framed gallery art, full-length mirror, pinch-pleat drapes, decor vignette, **8 hardwired architectural luminaires**, **plus 3 architectural HVAC register grates & return grilles** (`vent-grate-floor-brass`, `vent-grate-wall-linear`, `vent-grille-return-flush`) that auto-duct in `@kruschdev/pascal-plugin-hvac` | `12 48 00` / `26 51 00` / `23 37 13` |
| 6 | **Outdoor & Patio Living** | 6 | Teak patio sofa, slatted teak patio dining table, Adirondack chair, 10 ft octagonal patio umbrella, architectural gas fire pit table, poolside sun lounger | `12 93 00` |
| 7 | **Trees, Bushes & Plants** | 15 | Red Oak shade tree, Japanese Red Maple, Pine/Spruce evergreen, Italian columnar cypress, Mediterranean fan palm, ornamental olive tree, trimmed boxwood globe bush, clipped privacy hedge, flowering hydrangea shrub, fountain ornamental grass, potted fiddle-leaf fig, potted monstera, tall snake plant, cascading Boston fern, modern raised succulent trough | `32 93 00` / `12 45 00` |

## Core Capabilities

- **Room- & Site-Aware Auto-Furnishing + Exterior Landscaping (`furnishings_autopopulate`)**: Consumes `@kruschdev/pascal-mep-kernel/anatomy` (`compileBuildingAnatomy`) to detect rooms (living, media/theater, bedroom, dining, home office, entryway, patio), solid opening-free walls, doorway swing zones, and the building exterior footprint. Stages style-coherent furniture, AV/workstations, indoor houseplants, foundation bushes, rear privacy hedges, and shade/ornamental trees outside foundation root setbacks.
- **Procedural Botanical Engine**: Seeded deterministic branching (`mulberry32`) for deciduous trees, evergreens, palms, shrubs, hedges, ornamental grasses, and potted houseplants with live **season switching** (`spring`, `summer`, `autumn`, `winter` bare deciduous branches), **growth maturity** (`sapling`, `juvenile`, `mature`, `specimen`), and **pot/planter styles** (`none`, `terracotta`, `ceramic-white`, `ceramic-charcoal`, `woven-basket`, `concrete-trough`, `cedar-box`).
- **Ergonomics, Clearance, AV Acoustics, Electrical & Botanical Audits (`furnishings_audit_layout`)**:
  - `FRN-CLR-01` / `FRN-CLR-02` / `FRN-CLR-03`: 3D footprint overlap (furnishings, potted indoor plants, dining chairs, elevated AV, `surfaces:counter-slab` islands/vanities, and `catalog:sku-item` appliances/cabinets), full hinged door-swing & sliding/pocket/barn threshold clearance (`buildDoorClearancePrism`), and window-opening occlusion checks.
  - `FRN-CLR-04` / `FRN-CLR-05` / `FRN-CLR-06`: Floor HVAC supply register airflow clearance, indoor-only placement guard, and IPC 405.3.1 / IRC R307.1 plumbing fixture & shower/tub entry access clearance (`24"` / `0.61 m` step-in zone for showers/tubs; `21"` / `0.53 m` access zone for toilets, vanities, sinks, dishwashers, and washers via `buildPlumbingFixtureKeepoutPrisms`).
  - `FRN-ERG-01`: Coffee table to sofa legroom reach check (`0.35m–0.55m`).
  - `FRN-AV-01` / `FRN-AV-02`: TV viewing distance (THX/SMPTE FOV), eye-level mounting height, and L/R stereo speaker symmetry checks.
  - `FRN-ELC-01` / `FRN-ELC-02`: Room plug-in AV/workstation load aggregation (`> 1440W` 80% 15A branch circuit warning) and receptacle proximity check against `krusch:electrical`.
  - `FRN-BOT-01` / `FRN-BOT-02` / `FRN-BOT-03`: Exterior tree-to-foundation root clearance, outdoor-tree-indoors detection, and tree canopy crowding.
- **5-Tab FF&E & Landscape Schedule + Unified `pascal-bom/1.1` CSI Div 12 / 23 / 26 / 27 / 32 Priced BOM (`FurnishingsScheduleView`)**: Room staging breakdown, electrical load handoff table for `krusch:electrical`, botanical species schedule, interactive audit diagnostics, and formula-safe CSV exports (`csvCell`).
- **Spatial Grounding & 7-Axis Staging Diversity (`furnishings_compile_render_prompt` & `furnishings_check_directions_diversity`)**: Right-handed Pascal `(x, -z)` wall-elevation projection with Liang-Barsky continuous-wall room clipping, solid-wall invariants, tight-room scale locks, and 7-axis staging diversity + Jaccard duplicate guards.

## Subpath Exports & Entry Boundary Purity

| Subpath | Purpose | Runtime Constraints |
|---|---|---|
| `@kruschdev/pascal-plugin-furnishings` | Full Pascal Editor plugin, left-rail panel, 5-tab schedule view, live inspector, chat cards | Browser + `@pascal-app/editor` |
| `@kruschdev/pascal-plugin-furnishings/render` | Read-only 3D/2D node renderer manifest (`furnishingsRenderPlugin`) | Zero `@pascal-app/editor` or `next` |
| `@kruschdev/pascal-plugin-furnishings/furnishings` | Pure 86-item catalog, anatomy adapter, auto-furnisher, spatial grounding, audit engine, schedule & `pascal-bom/1.1` CSI BOM + CSV | Zero React, Three.js, or `@pascal-app/*` |
| `@kruschdev/pascal-plugin-furnishings/cad` | 86 procedural MIT Three.js CAD builders + per-build memoized PBR material pool | Zero React or `@pascal-app/*` |
| `@kruschdev/pascal-plugin-furnishings/agent-tools` | 10 pure Zod tool contracts for Pascal AI Chat & MCP | Zero React, Three.js, or `@pascal-app/editor` |
| `@kruschdev/pascal-plugin-furnishings/agent-operations` | Pure headless scene operations returning `{ result, changes }` | Zero React, Three.js, or `@pascal-app/editor` |

## Commands

```bash
bun install
bun run check        # tsc --noEmit + bun test suite + 5/5 entry boundary gates + production dist/ build
bun run export:cad   # Export all 86 clean-room binary .glb models into assets/cad/
```

## License

MIT. Created by [@kruschdev](https://github.com/kruschdev).

# Specification: `@kruschdev/pascal-plugin-furnishings` (`v0.1.0`)

## 1. Purpose & Strict Scope Boundary
`@kruschdev/pascal-plugin-furnishings` (`pluginId: 'krusch:furnishings'`) is a standalone MIT-licensed Pascal Editor Plugin API v1 package providing full interior FF&E staging, consumer electronics / home theater / workstation AV, soft goods & decor, outdoor/patio living, and procedural indoor/outdoor botanicals & landscaping (trees, bushes, hedges, shrubs, ornamental grasses, palms, and potted houseplants).

- **In Scope**: Freestanding seating, tables & desks, beds & freestanding storage (dressers, bookshelves, media consoles, credenzas, armoires), TVs, projectors, speakers, subwoofers, AV racks, turntables, desktop/laptop workstations, area rugs, lamps, architectural finish luminaires (chandeliers, pendants, sconces, recessed cans, ceiling fans), decorative HVAC register grates & return grilles (`vent-grate-*`, `vent-grille-*`), framed art, mirrors, drapes, patio furniture, fire pits, umbrellas, trees, bushes, hedges, flowering shrubs, grasses, potted houseplants, and raised planters.
- **Explicitly Out of Scope**: Built-in kitchen & bathroom cabinetry, millwork vanities, countertops (`@kruschdev/pascal-plugin-surfaces`), structural framing (`@kruschdev/pascal-plugin-structural`), plumbing piping & fixtures (`@kruschdev/pascal-plugin-plumbing`), concealed HVAC distribution & air handlers (`@kruschdev/pascal-plugin-hvac`), and hardwired electrical panels/branch wiring (`@kruschdev/pascal-plugin-electrical`).

## 2. Architecture & Subpath Contracts
| Subpath | Module | Purity Gate |
|---|---|---|
| `.` | `src/index.ts` | Full browser plugin, `EditorHostPanel`, `EditorHostView`, `InspectorExtension`, `PluginChatExtension` |
| `./render` | `src/render.ts` | Zero `@pascal-app/editor` or `next` |
| `./furnishings` | `src/furnishings/index.ts` | Zero `three`, `react`, `@pascal-app/*`, or `next` |
| `./cad` | `src/cad/index.ts` | Zero `react`, `react-dom`, `@pascal-app/editor`, or `next` |
| `./agent-tools` | `src/agent-tools.ts` | Pure Zod-only (`DECISIONS.md` E-016) |
| `./agent-operations` | `src/agent-operations.ts` | Pure headless `{ result, changes }` (`DECISIONS.md` E-018) |

## 3. Canonical Pascal Scene Nodes (`schemaVersion: 1`)
1. `furnishings:assembly` (`frnasm_*`): Whole-building style preset, budget tier, botanical season, and feature toggles.
2. `furnishings:item` (`frnitm_*`): 57 furniture, architectural lighting, decorative HVAC grate/grille, decor, and outdoor patio kinds with wood/fabric/metal finishes, dimensions, pricing, and optional `customGlbUrl`.
3. `furnishings:electronics` (`frnav_*`): 14 TV, projector, audio speaker, subwoofer, AV rack, turntable, and computer workstation kinds with screen diagonal, mount style, channel role, display state, and wattage (`wattageW`).
4. `furnishings:plant` (`frnplt_*`): 15 tree, bush, hedge, shrub, grass, and houseplant kinds with species, maturity (`sapling`..`specimen`), season (`spring`..`winter`), placement, pot style, canopy radius, and deterministic `seed`.

## 4. Verification Gates
- `bun run check-types` (`tsc --noEmit` with `strict: true`, `noUncheckedIndexedAccess: true`)
- `bun test src` (catalog, non-cabinetry invariant, URL/CSV security, auto-populate, all audit rules, all 86 procedural CAD models with 0 NaN & `min.y >= -0.02`, fresh material isolation, seasonal variation, all 8 agent operations)
- `bun run check:render` (5/5 entry boundary gates + root negative probe)
- `bun run build` (production ESM + `.d.ts` + zero `jsxDEV` + external `@kruschdev/pascal-mep-kernel` guard)
- `bun run export:cad` (86 binary `.glb` models with valid `glTF` header)

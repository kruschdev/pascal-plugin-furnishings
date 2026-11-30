# Pascal Plugin Furnishings (`AGENTS.md`)

> Standalone MIT FF&E, Consumer Electronics / AV / Workstations, Soft Goods, Outdoor Living & Procedural Botanicals / Landscape Plants Plugin for Pascal Editor (`@kruschdev/pascal-plugin-furnishings`, `pluginId: krusch:furnishings`).

## Hazards and Non-Negotiable Invariants

1. **Zero Kernel or Sibling Mutations**: Consume `@kruschdev/pascal-mep-kernel` v0.1.0 as-is. Never mutate the kernel or sibling plugins (`structural`, `plumbing`, `hvac`, `electrical`, `surfaces`, `catalog`).
2. **Strict Non-Cabinetry Scope Boundary**: `krusch:furnishings` owns freestanding furniture, soft goods/rugs/decor, architectural finish terminals (luminaires & decorative HVAC register grates/return grilles that coordinate with `krusch:electrical` and `krusch:hvac`), consumer electronics/TVs/speakers/computers, outdoor/patio furnishings, and indoor/outdoor botanicals (trees, bushes, hedges, shrubs, grasses, potted plants). It explicitly excludes built-in kitchen/bath cabinetry, millwork countertops, and concealed/built-in MEP distribution or equipment so BOMs never overlap with cabinetry or trade plugins.
3. **Entry Boundary Gates (`bun run check:render`)**:
   - `./render` (`src/render.ts`) MUST remain 100% free of `@pascal-app/editor` and `next` imports.
   - `./cad` (`src/cad/index.ts`) MUST remain 100% free of React and `@pascal-app/editor` imports.
   - `./agent-tools` (`src/agent-tools.ts`) MUST remain pure Zod-only (`E-016` contract purity).
   - `./agent-operations` (`src/agent-operations.ts`) MUST remain headless-pure (zero React, Three.js, viewer, or editor imports).
   - `./furnishings` (`src/furnishings/index.ts`) MUST remain pure framework-free TypeScript (zero React, Three.js, or `@pascal-app/*` imports).
4. **Geometry & GPU Resource Safety**:
   - Always allocate fresh PBR material pools via `createFurnishingsMaterialPool()` per CAD build call so Pascal `<GeometrySystem>` disposal never corrupts sibling meshes.
   - Always emit local-space geometry inside node `geometry` builders (Pascal's `ParametricNodeRenderer` applies `node.position` and `node.rotation` on the host group).
   - Optional `customGlbUrl` hydration MUST validate URLs via `isSafeAssetBaseUrl()`, clone templates via `cloneIsolatedTemplate()`, keep cache bounded (`MAX_GLB_CACHE = 48`), and guard stale async swaps with `isAttachedToActiveHierarchy()`.
5. **Plugin Store Isolation**: Keep all plugin UI state inside `src/ui/store.ts`; never extend Pascal's `useScene`, `useEditor`, or `useViewer` store definitions.
6. **CSV Formula Safety**: Always sanitize user-editable strings in schedule and BOM CSV exports through `csvCell()` (`src/furnishings/catalog.ts`).
7. **Electrical Demand Coordination**: Aggregate plug-in electronics/AV/computer wattage (`electricalDemandW`) cleanly for handoff to `@kruschdev/pascal-plugin-electrical`, without mutating electrical nodes.

## Quick Start

```bash
bun install
bun run check          # tsc --noEmit + bun test src + 5/5 entry boundary gates + dist/ build
bun run export:cad     # Export all 86 clean-room binary .glb CAD models into assets/cad/
```

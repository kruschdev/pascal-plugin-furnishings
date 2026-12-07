# Architecture & Entrypoint Purity (`@kruschdev/pascal-plugin-furnishings`)

## 1. Layered Package Architecture

```
src/
├── furnishings/          # Layer 1: Pure framework-free TS (zero React, Three.js, @pascal-app/*)
│   ├── types.ts          # Canonical enums, style presets, finish & botanical palettes
│   ├── catalog.ts        # 86 curated non-cabinetry item specs across 7 domains + search/swap/CSV/URL guards
│   ├── geometry.ts       # @kruschdev/pascal-mep-kernel/anatomy adapter + door/plumbing/obstacle keepout prisms
│   ├── autopopulate.ts   # Room- & site-aware auto-furnisher + exterior landscaper
│   ├── audit.ts          # 15-rule ergonomics, clearance (incl. FRN-CLR-06 shower/plumbing), AV, electrical & botanical auditor
│   ├── schedule.ts       # Room staging, electrical load handoff, botanical schedule & CSI Div 12/23/26/27/32 BOM
│   └── index.ts
├── cad/                  # Layer 2: Procedural Three.js CAD engine (zero React, @pascal-app/*)
│   ├── materials.ts      # Fresh-per-build PBR material pool + procedural DataTextures
│   ├── furniture-geometry.ts   # 57 furniture, lighting, HVAC grates, decor & outdoor patio procedural builders
│   ├── electronics-geometry.ts # 14 TV, speaker, projector, AV rack & desktop/laptop PC builders
│   ├── plants-geometry.ts      # 15 seeded organic tree, bush, hedge, grass & houseplant builders
│   ├── catalog.ts        # 86-model FURNISHINGS_CAD_CATALOG + unified dispatcher
│   └── index.ts
├── nodes/                # Layer 3: Pascal Plugin API v1 NodeDefinitions (editor-free)
│   ├── glb-hydration.ts  # Safe optional customGlbUrl loader (URL guard, LRU cache, isolated cloning)
│   ├── assembly.ts       # furnishings:assembly
│   ├── item.ts           # furnishings:item
│   ├── electronics.ts    # furnishings:electronics
│   ├── plant.ts          # furnishings:plant
│   └── parametrics.ts    # Auto-derived Inspector Parametrics
├── render.ts             # Editor-free ./render entry
├── agent-tools.ts        # Pure Zod-only ./agent-tools entry (8 tools, DECISIONS.md E-016)
├── agent-operations.ts   # Pure headless ./agent-operations entry (DECISIONS.md E-018)
├── ui/                   # Layer 5: Scoped Pascal Editor UI (isolated Zustand store)
│   ├── store.ts
│   ├── furnishings-panel.tsx
│   ├── inspector-card.tsx
│   ├── schedule-view.tsx
│   └── chat-card.tsx
└── index.ts              # Main browser entry (furnishingsPlugin, HostPanel, ScheduleView, ChatExtension)
```

## 2. Entry Boundary Purity Gates (`bun run check:render`)

All 5 isolation gates plus a negative root probe are enforced by `scripts/check-render-entry.ts`:

1. `./render` — zero `@pascal-app/editor` or `next` imports.
2. `./cad` — zero `react`, `react-dom`, `@pascal-app/editor`, or `next` imports.
3. `./agent-tools` — zero `three`, `react`, `react-dom`, `@pascal-app/viewer`, `@pascal-app/editor`, or `next` imports.
4. `./agent-operations` — zero `three`, `react`, `react-dom`, `@pascal-app/viewer`, `@pascal-app/editor`, or `next` imports.
5. `./furnishings` — zero `three`, `react`, `react-dom`, `@pascal-app/*`, or `next` imports.
6. Root negative probe — confirms `.` reaches `@pascal-app/editor` so the gate cannot pass silently.

## 3. Cross-Plugin Coordination & Non-Cabinetry Invariant

- **No Cabinetry Overlap**: Built-in kitchen/bath cabinetry and millwork vanities are explicitly excluded from `FURNISHINGS_CATALOG` and rejected by `furnishings_place_item`.
- **Kernel Integration**: Consumes `@kruschdev/pascal-mep-kernel/anatomy` (`compileBuildingAnatomy`) as an external dependency (`build-dist.ts` verifies it is never inlined).
- **Electrical Coordination (`krusch:electrical`)**: Aggregates all plug-in TV, speaker, subwoofer, AV receiver, desktop PC, standing desk, and lamp wattages per room (`electricalDemandW`), warns when any room exceeds 80% of a 15A 120V branch circuit (`1440W`), and checks receptacle cord reach (`<= 2.4m`) whenever `electrical:device` outlets are present in the scene.

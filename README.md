# BrickWall — IKEA Kallax & Lego Display Wall Planner

Plan a balanced, wall-worthy Lego display using real-world **IKEA Kallax** dimensions, cubby inserts, live clearance validation, LED night lighting preview, and an exportable IKEA shopping & build sheet.

## Stack

- **Package manager:** `pnpm`
- **Build tool:** `Vite 8`
- **Language:** `TypeScript` (strict `tsc -b`)
- **Lint & Format:** `Oxc` (`oxlint` + `oxfmt`)
- **Tests:** `Vitest`
- **UI:** React 19 + Mantine (themed to the warm Scandinavian studio palette in `src/theme.ts`); custom CSS in `src/index.css` covers only layout and the wall canvas

## Features

- **True-Scale Architectural Wall Canvas:** Accurate IKEA Kallax outer frame thickness (`4.2 cm`), inner dividers (`1.4 cm`), depth (`39.0 cm`), and clear cubby openings (`33.5 × 33.5 × 39.0 cm`).
- **Multiple Kallax Units & Mounts:** `1×3`, `1×4`, `2×2`, `2×3`, `2×4`, `3×4`, `4×4`, and `5×5` — vertical or horizontal where supported, with floor, metal underframe (`+18 cm`), or floating wall-mount options.
- **Inserts & Lighting:** Open cubbies, glass doors, 2-tier glass shelf dividers (great for dioramas, Speed Champions, and BrickHeadz), acrylic stepped risers, 2-drawer inserts, cabinet doors, and per-cubby warm/amber/neutral LED strips with **Night Preview**.
- **Pre-Seeded Lego Catalog + Custom Sets:** 34 popular sets with approximate display dimensions (`W × D × H`), SVG silhouettes, custom set creation, and Rebrickable CSV paste/import.
- **Smart Fit Validation:** Flags clean fits, tight clearances, depth/edge overhangs, blocked storage cubbies, and sets too large for a cubby (or ceiling height above a unit).
- **One-Click Auto-Arrange & Live Display Health Score:** Scores fit rate, horizontal wall symmetry, breathing room, and lighting/dust care out of 100.
- **IKEA Shopping List & Build Sheet:** Aggregates units, finishes, inserts, underframes, LED strip kits, anti-tip wall anchors, and set-by-set placement checklist with Markdown export.
- **Local Persistence & JSON Backup:** Auto-saves to `localStorage` with Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`) and full JSON export/import.

## Scripts

```bash
pnpm install      # Install dependencies
pnpm dev          # Start local dev server
pnpm typecheck    # Run TypeScript strict check (tsc -b)
pnpm lint         # Run oxlint
pnpm fmt          # Format src/ with oxfmt
pnpm fmt:check    # Verify formatting with oxfmt
pnpm test         # Run Vitest unit tests
pnpm build        # Typecheck + production Vite build
pnpm check        # Run typecheck, lint, fmt:check, test, and build
```

## Disclaimer

BrickWall is an independent planning tool and is not affiliated with IKEA or the LEGO Group. Set and furniture dimensions/prices are approximate—always double-check your exact assembled builds and wall studs before drilling or anchoring.

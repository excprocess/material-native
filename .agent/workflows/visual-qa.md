---
description: Run token-efficient Visual & Motion QA on M3E components using Playwright contact sheets, telemetry, and the Visual Rubric.
---

# Visual & Motion QA Workflow (`/visual-qa`)

Closed-loop visual and motion verification workflow with minimal token usage (only 2–3 composite contact sheets per target).

## Step 1 — Capture Target Contact Sheets & Telemetry
Run the native QA capture CLI (zero extra dependencies, runs against live Vite `src/`):
```powershell
npm run qa:capture -- --target=<target>
```
List available targets anytime with:
```powershell
npm run qa:capture -- --list
```

## Step 2 — Read Telemetry & Rubric
1. Read `tests/qa-out/<target>/telemetry.json` and check `autoAnomalies[]` first.
2. Reference `tests/qa/VISUAL_RUBRIC.md` (`R1.1`–`R8.3`).

## Step 3 — Inspect Composite Contact Sheets (Max 3 PNGs)
Open **only** the 2–3 composite PNGs in `tests/qa-out/<target>/` via `read_file`:
- Do **not** open individual raw frames or `.webm` recordings unless an anomaly or visual ambiguity requires 60fps inspection (`.webm` files are saved on-demand in `tests/qa-out/<target>/videos/`).

## Step 4 — Report & Closed-Loop Fix
Emit a concise QA table:
```
| Rule ID | Esito | Frame / Dettaglio |
|---------|-------|-------------------|
```
- If **any** `BLOCKER` fails or `autoAnomalies[]` is non-empty:
  1. Fix the root cause in `src/`.
  2. Re-run **only** `npm run qa:capture -- --target=<target>` and re-inspect the affected PNG.
  3. Only once all `BLOCKER` rules pass, run `npx tsc --noEmit`, `npm run audit:m3e`, and `npm run test:ui`.

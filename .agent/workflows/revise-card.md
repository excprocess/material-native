---
description: Revise and verify a single M3E card/editor without touching frozen core files
---

# Revise Card Workflow (`/revise-card <card-id>`)

Use this closed-loop workflow whenever revising, polishing, or fixing a single card and its editor.

## Step 1 — Pre-Flight & Contract Check
1. Run `npm run check:frozen` to confirm the working tree starts with `0` protected core files touched.
2. Read `.agent/rules/frozen-core.md` and `.agent/rules/card-contract.md` and respect every constraint strictly.

## Step 2 — Register / Update Visual QA Scenario
1. Inspect `tests/qa/scenarios/registry.ts` for `<card-id>`.
2. Add or update the scenario to cover:
   - Static matrix (`Light` / `Dark` × `Desktop 1280×800` / `Mobile 390×844`).
   - Popup / sub-pane motion sequence (`open`, `side-pane`, `close`) with telemetry assertions.
   - Mobile popup + Visual Editor (`IT Light` & `EN Dark`).

## Step 3 — Capture & Inspect Baseline
1. Run `npm run qa:capture -- --target=<card-id>`.
2. Read `tests/qa-out/<card-id>/telemetry.json` and `tests/qa/VISUAL_RUBRIC.md`.
3. Visually inspect the 2–3 composite PNGs in `tests/qa-out/<card-id>/` via `read_file` and log every `BLOCKER` and `WARN` by Rule ID (`R1.1`–`R8.3`).

## Step 4 — Surgical Card/Editor Fixes (Zero Core Edits)
1. Apply fixes **only** inside the target card (`src/cards/...`), its editor (`src/editors/...`), and targeted tests.
2. **Never** edit any file listed in `.agent/rules/frozen-core.md` without explicit user permission.

## Step 5 — Closed-Loop Verification Gate
1. Re-run `npm run qa:capture -- --target=<card-id>` and re-inspect the composite PNGs until `0 BLOCKER` and `Auto-anomalies: 0`.
2. Run the full verification gate in sequence and confirm **100% green** before proposing a production build:
   - `npx tsc --noEmit`
   - `npm run audit:m3e`
   - `npm run check:frozen`
   - `npm run test:ui`

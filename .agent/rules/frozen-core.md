---
trigger: always_on
---

# Frozen Core Files (NO-TOUCH Policy)

The following **9 core files** are structurally frozen and verified across desktop and mobile motion, safe-area, portal, scroll-lock, and press physics.

## FROZEN CORE List
- `src/components/m3e-dialog.ts`
- `src/components/m3e-sub-sheet.ts`
- `src/components/m3e-popup-header.ts`
- `src/components/m3e-linear-progress.ts`
- `src/components/m3e-media-popup.ts`
- `src/utils/dialog-motion.ts`
- `src/utils/sheet-detents.ts`
- `src/utils/scroll-lock.ts`
- `src/utils/m3e-press.ts`

## Operational Rule
- **DO NOT** modify any file in the `FROZEN CORE` list while revising individual cards, badges, features, or editors, **unless** the user explicitly names that file and authorizes editing it.
- If a card revision surfaces an apparent limitation in a frozen core file:
  1. First adapt the card to the existing `<m3e-dialog>` / `<m3e-sub-sheet>` / `<m3e-popup-header>` contract (see `.agent/rules/card-contract.md`).
  2. If adapting the card is genuinely impossible without touching a frozen file, **stop and ask the user for explicit confirmation** before editing any core file.
- Always run `npm run check:frozen` before committing or proposing a build.

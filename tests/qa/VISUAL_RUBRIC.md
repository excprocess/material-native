# Material 3 Expressive — Visual & Motion QA Rubric

Master rubric used by Antigravity (`/visual-qa`) to audit contact sheets, motion filmstrips, and telemetry in `tests/qa-out/<target>/`.
Every rule has a unique ID (`R1.1`–`R8.3`), a binary failure criterion, and a severity (`BLOCKER` or `WARN`).

---

## R1 — Static Rendering (Desktop `1280×800` + Mobile `390×844`, Light & Dark)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R1.1` | `BLOCKER` | Contrast & M3E tokens consistent across Light and Dark themes (zero unreadable hardcoded colors). |
| `R1.2` | `BLOCKER` | Zero clipping, text/icon overlap, or unintended horizontal overflow. |
| `R1.3` | `WARN` | Symmetric geometry (balanced padding, `1:1` circles on dials/rings/avatars, coherent M3E corner radii). |
| `R1.4` | `WARN` | Faithful proportions on `<m3e-slider>` / Google Home sliders and clean `<m3e-badge>` anchoring. |
| `R1.5` | `WARN` | Edge states (`unavailable`, `unknown`, empty) remain clean and legible. |

## R2 — Open, Close & Backdrop (`<m3e-dialog>` & `<m3e-sub-sheet>`)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R2.1` | `BLOCKER` | **Atomic enter/exit:** never an empty white/black box on close, never delayed faded content inside an already-opaque surface on open. |
| `R2.2` | `BLOCKER` | **Backdrop sync & monotonicity:** backdrop fades with surface (never 1-frame snap leaving popup isolated) and **never flashes darker** (`delta > +0.04`) on drag-to-dismiss release. |
| `R2.3` | `BLOCKER` | **Uniform scale:** zero oval/squashed distortion (`|width - height| <= 2px` on dials/circles) in every animation frame. |
| `R2.4` | `BLOCKER` | **Standard desktop geometry:** centered in viewport, detached from all edges, all 4 corners rounded (`>= 24px`) at rest and during close. |
| `R2.5` | `BLOCKER` | **Scroll isolation & zero jump:** underlying page never resets to `scrollTop = 0` on open, stays still on backdrop wheel; internal lists scroll smoothly. |

## R3 — Headers (`<m3e-popup-header>` & Collapsing Large Header)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R3.1` | `WARN` | Close `X` / back `←` symmetric inset from top and left edges (`delta <= 2px`). |
| `R3.2` | `BLOCKER` | Zero stacked double header (e.g. `X Name` above `← Scenes`). |
| `R3.3` | `WARN` | Zero duplicate Power buttons or duplicate titles. |
| `R3.4` | `BLOCKER` | Header subtitle stays frozen (no vertical title jump) until close animation completes. |
| `R3.5` | `BLOCKER` | Fullscreen Collapsing Large Header: large hero title at `scrollTop = 0`, smooth collapse into compact top bar on scroll, clean revert at `scrollTop = 0`. |

## R4 — Dual-Pane & Sub-Popups Desktop (`> 600px`)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R4.1` | `BLOCKER` | Zero vertical divider line (`border-left: 0`). |
| `R4.2` | `BLOCKER` | Primary column stability: zero bounce/compression on dial or tiles when opening/closing side-pane. |
| `R4.3` | `BLOCKER` | Zero overlap of closing side-pane over left primary column (`slotLeft >= primaryRight - 2`). |
| `R4.4` | `BLOCKER` | All 4 corners rounded after close; zero right-edge label clipping (`History`, `Scenes`) or bottom clipping (`Ciabatta → Presa`); ergonomic max-height cap (`<= 540px` when primary is compact) with internal scroll. |
| `R4.5` | `BLOCKER` | Media Player `Cast`/`Remote`: synchronized direct open, single continuous morph on close (no narrow vertical intermediate phase or horizontal teleport). |

## R5 — Fullscreen Mode (Desktop & Mobile)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R5.1` | `BLOCKER` | Full `100%` viewport coverage (zero dark bottom strip or side margins, `border-radius: 0`, `box-shadow: none`). |
| `R5.2` | `BLOCKER` | Single active scrollbar bound to fullscreen popup content, reaching the last row without clipping. |

## R6 — Mobile Bottom-Sheet, Sub-Sheet & Detents (`390×844` + `--m3e-safe-top: 36px`)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R6.1` | `BLOCKER` | Flush `bottom: 0` in `resting`; continuous climb behind `36px` status bar to `top: 0` with zero `36px` step, handle never entering `0..36px`, and zero settle jump. |
| `R6.2` | `BLOCKER` | Drag handle continuously visible (`opacity: 1`, no `300ms` pop-in); zero white focus ring on open. |
| `R6.3` | `BLOCKER` | Header & filter chips stay pinned during internal scroll; dynamic content growth never collapses sheet. |
| `R6.4` | `BLOCKER` | Pull-down from `expanded` always lands on rounded `resting` (never dismisses in the same gesture); `<m3e-confirm-dialog>` never expands to fullscreen. |

## R7 — Interactions (`m3ePress`) & Domain Semantics
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R7.1` | `WARN` | Clean morph reset after `hold_action` (zero double borders). |
| `R7.2` | `BLOCKER` | Zero ghost ripple when initiating a vertical touch drag on option rows. |
| `R7.3` | `WARN` | Confirmations use `<m3e-confirm-dialog>`; domain semantics respected (on/off-only lights without dimmer bar, selectors without double-snap). |

## R8 — Visual Editors (`src/editors/`)
| ID | Severity | Pass / Failure Criterion |
|----|----------|--------------------------|
| `R8.1` | `WARN` | Uniform spacing; long toggle labels on single line without overlap. |
| `R8.2` | `WARN` | Full IT/EN localization without redundant parentheticals `(...)`. |
| `R8.3` | `WARN` | Contextual options match real entity capabilities with zero duplicates. |

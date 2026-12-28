import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const CARDS_DIR = path.join(SRC_DIR, 'cards');
const DIST_DIR = path.join(ROOT, 'dist');

function walkTs(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkTs(full));
    else if (entry.name.endsWith('.ts')) results.push(full);
  }
  return results;
}

function rel(filePath) {
  return path.relative(ROOT, filePath).replaceAll('\\', '/');
}

const violations = [];

// Check 1: Lazy editors (no static editor imports in src/cards/*.ts)
if (fs.existsSync(CARDS_DIR)) {
  const staticEditorRe = /^\s*import\s+['"](?:\.\.?\/editors\/)/m;
  for (const file of fs.readdirSync(CARDS_DIR).filter((f) => f.endsWith('.ts'))) {
    const full = path.join(CARDS_DIR, file);
    const content = fs.readFileSync(full, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (staticEditorRe.test(line)) {
        violations.push(`[lazy-editor] ${rel(full)}:${idx + 1} -> static editor import: ${line.trim()}`);
      }
    });
  }
}

// Check 2: Static close X (no :active { transform: scale(...) } on close button selectors)
const closeSelectorRe = /\.(?:m3e-)?(?:popup-|dialog-|sheet-|scrub-)?close-btn[^{]*:active[^{]*\{[^}]*transform\s*:\s*scale\(/g;
for (const file of walkTs(SRC_DIR)) {
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = closeSelectorRe.exec(content)) !== null) {
    const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
    violations.push(`[static-close-x] ${rel(file)}:${lineNo} -> close button uses transform: scale() on :active`);
  }
}

// Check 3: Unified font (no hardcoded Roboto/Arial/Helvetica outside src/styles/m3e-tokens.ts)
const fontRe = /font-family\s*[:=][^;\n>]*\b(Roboto|Arial|Helvetica)\b/i;
const tokensFile = path.resolve(SRC_DIR, 'styles', 'm3e-tokens.ts');
for (const file of walkTs(SRC_DIR)) {
  if (path.resolve(file) === tokensFile) continue;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const m = line.match(fontRe);
    if (m) {
      violations.push(`[font-family] ${rel(file)}:${idx + 1} -> hardcoded "${m[1]}": ${line.trim()}`);
    }
  });
}

// Check 4: .m3e-icon-btn must use 50%, never 9999px
const primitivesFile = path.join(SRC_DIR, 'styles', 'm3e-primitives.ts');
if (fs.existsSync(primitivesFile)) {
  const content = fs.readFileSync(primitivesFile, 'utf8');
  const iconBtnBlock = content.match(/\.m3e-icon-btn\s*\{[^}]*\}/);
  if (iconBtnBlock && /border-radius\s*:[^;]*9999px/.test(iconBtnBlock[0])) {
    violations.push(`[icon-btn-radius] src/styles/m3e-primitives.ts -> .m3e-icon-btn must use 50%, not 9999px`);
  }
}

// Check 6: Sub-sheets in src/cards/*.ts must have animated close (animateSubSheetClose or delayed Closing state)
if (fs.existsSync(CARDS_DIR)) {
  for (const file of fs.readdirSync(CARDS_DIR).filter((f) => f.endsWith('.ts'))) {
    const full = path.join(CARDS_DIR, file);
    const content = fs.readFileSync(full, 'utf8');
    if (content.includes('m3e-side-pane')) {
      const hasAnimatedClose =
        content.includes('<m3e-sub-sheet') ||
        content.includes('animateSubSheetClose') ||
        (content.includes('is-closing') && /Closing\s*=\s*true/.test(content));
      if (!hasAnimatedClose) {
        violations.push(`[sub-sheet-close] ${rel(full)} -> uses .m3e-side-pane without animateSubSheetClose or delayed is-closing state`);
      }
    }
  }
}

// Check 7: .m3e-side-pane overflow: hidden in m3e-tokens.ts must be paired with overflow-y: auto child
if (fs.existsSync(tokensFile)) {
  const content = fs.readFileSync(tokensFile, 'utf8');
  if (/\.m3e-side-pane\s*\{[^}]*overflow\s*:\s*hidden/.test(content)) {
    const hasScrollChild = /m3e-side-pane\s*>[^\{]*\{[^}]*overflow-y\s*:\s*auto/.test(content);
    if (!hasScrollChild) {
      violations.push(`[side-pane-mobile-overflow] src/styles/m3e-tokens.ts -> .m3e-side-pane has overflow: hidden without an overflow-y: auto child rule`);
    }
  }
}

// Check 8: touchmove handlers calling preventDefault() must use composedPath() (or guardDialogTouchMove)
const scrollLockFile = path.resolve(SRC_DIR, 'utils', 'scroll-lock.ts');
for (const file of walkTs(SRC_DIR)) {
  if (path.resolve(file) === scrollLockFile) continue;
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (/addEventListener\s*\(\s*['"]touchmove['"]/.test(line)) {
      const windowSlice = lines.slice(idx, Math.min(lines.length, idx + 15)).join('\n');
      if (/preventDefault\s*\(/.test(windowSlice) && !/composedPath\s*\(|guardDialogTouchMove/.test(windowSlice)) {
        violations.push(`[touchmove-composed-path] ${rel(file)}:${idx + 1} -> touchmove calls preventDefault() without composedPath() or guardDialogTouchMove`);
      }
    }
  });
}

// Check 9: Forbid position: absolute on .m3e-side-pane > *
const sidePaneAbsRe = /\.m3e-side-pane\s*>\s*\*\s*\{[^}]*position\s*:\s*absolute/g;
for (const file of walkTs(SRC_DIR)) {
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = sidePaneAbsRe.exec(content)) !== null) {
    const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
    violations.push(`[side-pane-no-absolute] ${rel(file)}:${lineNo} -> .m3e-side-pane > * must not use position: absolute`);
  }
}

// Check 10: <m3e-option-selector> inside <m3e-sub-sheet> must pass headless
const subSheetBlockRe = /<m3e-sub-sheet[\s\S]*?<\/m3e-sub-sheet>/g;
const optSelTagRe = /<m3e-option-selector\b[^>]*>/g;
for (const file of walkTs(SRC_DIR)) {
  const content = fs.readFileSync(file, 'utf8');
  let blockMatch;
  while ((blockMatch = subSheetBlockRe.exec(content)) !== null) {
    let tagMatch;
    while ((tagMatch = optSelTagRe.exec(blockMatch[0])) !== null) {
      const tag = tagMatch[0];
      if (!/\.headless\s*=\s*\$\{true\}|\bheadless\b/.test(tag)) {
        const lineNo = content.slice(0, blockMatch.index + tagMatch.index).split(/\r?\n/).length;
        violations.push(`[sub-sheet-option-headless] ${rel(file)}:${lineNo} -> <m3e-option-selector> inside <m3e-sub-sheet> must set headless`);
      }
    }
  }
}

// Check 11: No raw navigator.vibrate outside src/utils/haptics.ts
const hapticsFile = path.resolve(SRC_DIR, 'utils', 'haptics.ts');
for (const file of walkTs(SRC_DIR)) {
  if (path.resolve(file) === hapticsFile) continue;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (/navigator\.vibrate/.test(line)) {
      violations.push(`[no-raw-vibrate] ${rel(file)}:${idx + 1} -> use triggerHaptic() from src/utils/haptics.ts instead of navigator.vibrate`);
    }
  });
}

// Check 12: Sub-editor isolation (no raw value-changed/config-changed dispatch; inline @value-changed must call stopPropagation)
const subEditorNames = new Set([
  'm3e-popup-header-editor.ts',
  'm3e-custom-popup-editor.ts',
  'm3e-remote-custom-controls-editor.ts',
  'm3e-feature-sub-editor.ts',
]);
for (const file of walkTs(SRC_DIR)) {
  if (!subEditorNames.has(path.basename(file))) continue;
  const content = fs.readFileSync(file, 'utf8');
  const rawEmitRe = /new\s+CustomEvent(?:<[^>]+>)?\s*\(\s*['"](?:value-changed|config-changed)['"]/g;
  let m;
  while ((m = rawEmitRe.exec(content)) !== null) {
    const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
    violations.push(`[sub-editor-isolation] ${rel(file)}:${lineNo} -> sub-editor must emit dedicated event (m3e-header-changed / m3e-sub-changed / controls-changed)`);
  }
  const inlineHandlerRe = /@value-changed\s*=\s*\$\{\s*\([^)]*\)\s*=>\s*\{([\s\S]{0,180})/g;
  while ((m = inlineHandlerRe.exec(content)) !== null) {
    if (!/stopPropagation\s*\(/.test(m[1])) {
      const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
      violations.push(`[sub-editor-isolation] ${rel(file)}:${lineNo} -> inline @value-changed handler must call e.stopPropagation()`);
    }
  }
}

// Check 13: Forbid raw <dialog class="m3e-dialog"> / openModalDialog / closeModalDialog outside m3e-dialog.ts & dialog-motion.ts
const dialogComponentFile = path.resolve(SRC_DIR, 'components', 'm3e-dialog.ts');
const dialogMotionFile = path.resolve(SRC_DIR, 'utils', 'dialog-motion.ts');
const legacyDialogFiles = new Set([
  'm3e-alarm-card.ts',
  'm3e-assist-card.ts',
  'm3e-calendar-card.ts',
  'm3e-distribution-card.ts',
  'm3e-gallery-card.ts',
  'm3e-people-card.ts',
  'm3e-timer-card.ts',
  'm3e-todo-card.ts',
  'm3e-plant-popup.ts',
  'm3e-selector-feature.ts',
]);
const rawDialogWarnings = [];
for (const file of walkTs(SRC_DIR)) {
  const abs = path.resolve(file);
  if (abs === dialogComponentFile || abs === dialogMotionFile) continue;
  const content = fs.readFileSync(file, 'utf8');
  const hasRaw =
    /<dialog\b[^>]*class=["'][^"']*m3e-dialog/.test(content) ||
    /\b(?:openModalDialog|closeModalDialog)\s*\(/.test(content);
  if (!hasRaw) continue;
  const base = path.basename(file);
  if (legacyDialogFiles.has(base)) {
    rawDialogWarnings.push(`[dialog-migration] ${rel(file)} still uses raw <dialog>/openModalDialog (Phase 3C migration pending)`);
  } else {
    violations.push(`[no-raw-dialog] ${rel(file)} -> use <m3e-dialog> instead of raw <dialog> / openModalDialog / closeModalDialog`);
  }
}

// Check 14: <m3e-sub-sheet> must emit 'm3e-sub-closed' (never 'm3e-closed') and callers must bind @m3e-sub-closed=
const subSheetPath = path.join(SRC_DIR, 'components', 'm3e-sub-sheet.ts');
if (fs.existsSync(subSheetPath)) {
  const subSheetSrc = fs.readFileSync(subSheetPath, 'utf8');
  if (/new\s+CustomEvent(?:<[^>]+>)?\s*\(\s*['"]m3e-closed['"]/.test(subSheetSrc)) {
    violations.push('[sub-sheet-event-name] src/components/m3e-sub-sheet.ts must emit "m3e-sub-closed", not "m3e-closed"');
  }
}
for (const file of walkTs(SRC_DIR)) {
  const content = fs.readFileSync(file, 'utf8');
  const re = /<m3e-sub-sheet\b[^>]*>/gs;
  let m;
  while ((m = re.exec(content)) !== null) {
    if (/@m3e-closed\s*=/.test(m[0])) {
      violations.push(`[sub-sheet-event-name] ${rel(file)} binds @m3e-closed= on <m3e-sub-sheet> (use @m3e-sub-closed=)`);
    }
  }
}

// Check 15: Single scroll owner (overscroll-behavior: contain only in dialog/sub-sheet/tokens + legacy allowlist)
const singleScrollOwners = new Set([
  path.resolve(SRC_DIR, 'components', 'm3e-dialog.ts'),
  path.resolve(SRC_DIR, 'components', 'm3e-sub-sheet.ts'),
  tokensFile,
]);
// Legacy allowlist: rimuovere a migrazione avvenuta
const singleScrollLegacyAllowlist = legacyDialogFiles;
const overscrollContainRe = /overscroll-behavior(?:-y)?\s*:\s*contain\b/;
for (const file of walkTs(SRC_DIR)) {
  const abs = path.resolve(file);
  if (singleScrollOwners.has(abs) || singleScrollLegacyAllowlist.has(path.basename(file))) continue;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    if (overscrollContainRe.test(line)) {
      violations.push(
        `[single-scroll-owner] ${rel(file)}:${idx + 1} -> overscroll-behavior: contain su un contenitore interno blocca lo scroll-chaining in Chromium anche senza overflow. Delegalo a .m3e-dialog-body / .sub-sheet-body; NON usare preventDefault() su touchmove come workaround.`,
      );
    }
  });
}

// Check 16: Forbid touch-action: none on dialog/surface/body/sub-sheet-body outside legacy allowlist
const dialogTouchNoneRe = /((?:dialog\.m3e-dialog|\.m3e-dialog-surface|\.m3e-dialog-body|\.sub-sheet-body)[^{]*)\{([^}]*)\}/g;
for (const file of walkTs(SRC_DIR)) {
  if (legacyDialogFiles.has(path.basename(file))) continue;
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = dialogTouchNoneRe.exec(content)) !== null) {
    const selector = m[1];
    const body = m[2];
    if (/\.m3e-dialog-header-slot|\.m3e-sheet-handle-zone|\.sheet-header/.test(selector)) continue;
    if (/touch-action\s*:\s*none\b/.test(body)) {
      const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
      violations.push(
        `[no-dialog-touch-action-none] ${rel(file)}:${lineNo} -> ${selector.trim()} must not use touch-action: none (only allowed on drag handles and slider/dial controls)`,
      );
    }
  }
}

// Check 17: Safe-area-inset-top must use var(--m3e-safe-top) outside src/styles/m3e-tokens.ts
const envSafeTopRe = /env\(\s*safe-area-inset-top\b/;
const safeAreaWarnings = [];
for (const file of walkTs(SRC_DIR)) {
  if (path.resolve(file) === tokensFile) continue;
  const base = path.basename(file);
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (!envSafeTopRe.test(line)) return;
    if (legacyDialogFiles.has(base)) {
      safeAreaWarnings.push(
        `[safe-area-token-only] ${rel(file)}:${idx + 1} -> usa var(--m3e-safe-top) da src/styles/m3e-tokens.ts invece di env(safe-area-inset-top)`,
      );
    } else {
      violations.push(
        `[safe-area-token-only] ${rel(file)}:${idx + 1} -> usa var(--m3e-safe-top) da src/styles/m3e-tokens.ts invece di env(safe-area-inset-top)`,
      );
    }
  });
}

// Check 18: Symmetric close/back button inset & size must use tokens outside m3e-tokens.ts / m3e-primitives.ts
const closeBtnSelectorsRe = /(\.(?:close-btn|m3e-close-btn|sheet-close-btn|header-close|m3e-ph-lead-btn|map-overlay-btn)[^{]*)\{([^}]*)\}/g;
const closeDimPropRe = /\b(top|left|margin-top|margin-left|width|height)\s*:\s*([^;\n}]+)/g;
const allowedCloseValueRe = /var\(--m3e-(?:close-inset|close-size|safe-top|sheet-handle-clearance)\)|^0(?:px)?$|^auto$|^50%$/;
for (const file of walkTs(SRC_DIR)) {
  const abs = path.resolve(file);
  if (abs === tokensFile || abs === path.resolve(primitivesFile)) continue;
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = closeBtnSelectorsRe.exec(content)) !== null) {
    const selector = m[1];
    if (selector.includes('::after') || selector.includes('svg') || selector.includes('ha-icon')) continue;
    const body = m[2];
    const baseLine = content.slice(0, m.index).split(/\r?\n/).length;
    let dm;
    closeDimPropRe.lastIndex = 0;
    while ((dm = closeDimPropRe.exec(body)) !== null) {
      const prop = dm[1];
      const val = dm[2].trim();
      if (!allowedCloseValueRe.test(val) && /\d+px\b/.test(val)) {
        violations.push(
          `[close-button-inset-token-only] ${rel(file)}:${baseLine} -> ${selector.trim()} sets ${prop}: ${val}. La posizione/dimensione di X e ← nei popup deve provenire esclusivamente da --m3e-close-inset e --m3e-close-size (o dalla primitiva condivisa) per garantire simmetria globale.`,
        );
      }
    }
  }
}

// Check 21: Hard error if close/back button sets overflow: visible, omits overflow: hidden, or omits <=22px / --m3e-close-icon-size icon sizing
const closeBtnRuleRe = /(\.(?:m3e-close-btn|close-btn|m3e-ph-lead-btn|sheet-close-btn|back-btn|header-btn)(?!\s*(?::|ha-icon|svg|\.[a-z]))[^{]*)\{([^}]*)\}/g;
const closeBtnIconRe = /\.(?:m3e-close-btn|close-btn|m3e-ph-lead-btn|sheet-close-btn|back-btn|header-btn)[^{]*(?:svg|ha-icon)[^{]*\{([^}]*)\}/g;
for (const file of walkTs(SRC_DIR)) {
  const r = rel(file);
  const content = fs.readFileSync(file, 'utf8');
  let m;
  let definesSizedClose = false;
  while ((m = closeBtnRuleRe.exec(content)) !== null) {
    const selector = m[1].trim();
    const body = m[2];
    if (selector.includes('::')) continue;
    if (selector.includes('.header-btn') && !r.endsWith('m3e-sub-sheet.ts')) continue;
    const baseLine = content.slice(0, m.index).split(/\r?\n/).length;
    if (/\boverflow\s*:\s*visible\b/.test(body)) {
      violations.push(
        `[close-button-clip-and-icon-size] ${r}:${baseLine} -> ${selector} sets overflow: visible (must use overflow: hidden so ripple stays inside the circle).`,
      );
    }
    if (/width\s*:\s*var\(--m3e-close-size/.test(body)) {
      definesSizedClose = true;
      if (!/\boverflow\s*:\s*hidden\b/.test(body)) {
        violations.push(
          `[close-button-clip-and-icon-size] ${r}:${baseLine} -> ${selector} defines --m3e-close-size without overflow: hidden.`,
        );
      }
    }
  }
  if (definesSizedClose) {
    let hasIconSize = false;
    let im;
    closeBtnIconRe.lastIndex = 0;
    while ((im = closeBtnIconRe.exec(content)) !== null) {
      const ibody = im[1];
      if (/--m3e-close-icon-size/.test(ibody)) {
        hasIconSize = true;
        break;
      }
      const wMatch = ibody.match(/(?:width|--mdc-icon-size)\s*:\s*(\d+)px\b/);
      if (wMatch && Number(wMatch[1]) <= 22) {
        hasIconSize = true;
        break;
      }
    }
    if (!hasIconSize) {
      violations.push(
        `[close-button-clip-and-icon-size] ${r} defines a close/back button with --m3e-close-size without sizing its inner svg/ha-icon to var(--m3e-close-icon-size) (<= 22px).`,
      );
    }
  }
}

// Check 22: Hard error if full-bleed intermediate wrappers clip horizontal bleed
for (const file of walkTs(SRC_DIR)) {
  const r = rel(file);
  const content = fs.readFileSync(file, 'utf8');
  if (r.endsWith('m3e-light-control.ts')) {
    const wrapperRe = /(:host|\.capsule-stage)\s*\{([^}]*)\}/g;
    let wm;
    while ((wm = wrapperRe.exec(content)) !== null) {
      if (/\boverflow(?:-x)?\s*:\s*hidden\b/.test(wm[2])) {
        const lineNo = content.slice(0, wm.index).split(/\r?\n/).length;
        violations.push(
          `[no-bleed-clip-wrapper] ${r}:${lineNo} -> ${wm[1]} sets overflow(-x): hidden, which clips full-bleed .swatch-bar before the dialog edge.`,
        );
      }
    }
    const swatchRe = /\.swatch-bar\s*\{([^}]*)\}/g;
    let sm;
    while ((sm = swatchRe.exec(content)) !== null) {
      if (/\bmax-width\s*:\s*100%\b/.test(sm[1])) {
        const lineNo = content.slice(0, sm.index).split(/\r?\n/).length;
        violations.push(
          `[no-bleed-clip-wrapper] ${r}:${lineNo} -> .swatch-bar sets max-width: 100%, which breaks .m3e-bleed-x negative margin bleed.`,
        );
      }
    }
  }
  const bleedRe = /\.m3e-bleed-x[^{]*\{([^}]*)\}/g;
  let bm;
  while ((bm = bleedRe.exec(content)) !== null) {
    if (/\bmax-width\s*:\s*100%\b/.test(bm[1])) {
      const lineNo = content.slice(0, bm.index).split(/\r?\n/).length;
      violations.push(
        `[no-bleed-clip-wrapper] ${r}:${lineNo} -> .m3e-bleed-x rule sets max-width: 100%, breaking negative margin bleed.`,
      );
    }
  }
}

// Check 23: Opaque physical sheets (no surface opacity fade in sheet-drag, no box-shadow on mobile sub-sheet, no chevron-down close icon)
{
  const dragFile = path.join(SRC_DIR, 'utils', 'sheet-drag.ts');
  if (fs.existsSync(dragFile)) {
    const dc = fs.readFileSync(dragFile, 'utf8');
    if (/sheetEl\.style\.opacity|sheetEl\.parentElement\.style\.opacity/.test(dc)) {
      violations.push(
        `[opaque-physical-sheets] src/utils/sheet-drag.ts mutates sheetEl (or parentElement) opacity during drag; fade only a non-ancestor sibling backdrop.`,
      );
    }
    if (/backdropEl\s*=\s*sheetEl\?\.parentElement/.test(dc)) {
      violations.push(
        `[opaque-physical-sheets] src/utils/sheet-drag.ts assigns sheetEl.parentElement as backdropEl; this fades the sheet itself during drag.`,
      );
    }
  }
  const subSheetFile = path.join(SRC_DIR, 'components', 'm3e-sub-sheet.ts');
  if (fs.existsSync(subSheetFile)) {
    const sc = fs.readFileSync(subSheetFile, 'utf8');
    const sheetBlockRe = /\.sheet\s*\{([^}]*)\}/g;
    let sm;
    while ((sm = sheetBlockRe.exec(sc)) !== null) {
      const bsMatch = sm[1].match(/\bbox-shadow\s*:\s*([^;]+);/);
      if (bsMatch && bsMatch[1].trim() !== 'none') {
        const lineNo = sc.slice(0, sm.index).split(/\r?\n/).length;
        violations.push(
          `[opaque-physical-sheets] src/components/m3e-sub-sheet.ts:${lineNo} -> .sheet sets box-shadow: ${bsMatch[1].trim()} (must be none on mobile bottom sheets).`,
        );
      }
    }
  }
  for (const fname of ['m3e-sub-sheet.ts', 'm3e-option-selector.ts', 'm3e-color-selector.ts']) {
    const fp = path.join(SRC_DIR, 'components', fname);
    if (fs.existsSync(fp) && /\bCHEVRON_DOWN_SVG\b/.test(fs.readFileSync(fp, 'utf8'))) {
      violations.push(
        `[opaque-physical-sheets] src/components/${fname} still defines CHEVRON_DOWN_SVG; use standard X close icon (or back arrow) across all selectors.`,
      );
    }
  }
}

// Check 19: Warn/error on asymmetric literal pixel padding-top vs padding-left on popup headers/surfaces
const headerPadRe = /(\.(?:m3e-dialog-surface|popup-header|dialog-header|sheet-header|train-sheet|transit-sheet)[^{]*)\{([^}]*)\}/g;
const asymmetricHeaderWarnings = [];
for (const file of walkTs(SRC_DIR)) {
  const abs = path.resolve(file);
  if (abs === tokensFile || abs === path.resolve(primitivesFile)) continue;
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = headerPadRe.exec(content)) !== null) {
    const selector = m[1];
    const body = m[2];
    const padMatch = body.match(/\bpadding\s*:\s*(\d+)px\s+(\d+)px(?:\s+\d+px)?(?:\s+(\d+)px)?\s*;/);
    if (padMatch) {
      const pTop = Number(padMatch[1]);
      const pLeft = Number(padMatch[3] ?? padMatch[2]);
      if (pTop !== pLeft && !/var\(--m3e-(?:safe-top|sheet-handle-clearance|close-inset)\)/.test(body)) {
        const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
        asymmetricHeaderWarnings.push(
          `[no-asymmetric-popup-header-padding] ${rel(file)}:${lineNo} -> ${selector.trim()} has asymmetric padding-top (${pTop}px) vs padding-left (${pLeft}px); use var(--m3e-close-inset)`,
        );
      }
    }
  }
}

// Check 20: Warn if popup header containers vertically center close button instead of flex-start
const verticalCenterHeaderRe = /(\.(?:m3e-dialog-header|sheet-header|m3e-ph-sticky-bar|dialog-header|popup-header)[^{]*)\{([^}]*)\}/g;
const verticalCenterWarnings = [];
for (const file of walkTs(SRC_DIR)) {
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = verticalCenterHeaderRe.exec(content)) !== null) {
    const selector = m[1];
    const body = m[2];
    if (/align-items\s*:\s*center\b/.test(body)) {
      const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
      verticalCenterWarnings.push(
        `[no-vertical-center-close-btn] ${rel(file)}:${lineNo} -> ${selector.trim()} uses align-items: center (use flex-start so X/← never shifts when subtitles wrap)`,
      );
    }
  }
}

// Check 21 (BLOCKING): two-phase-close-no-premature-clear
// Disallow clearing data state inside @m3e-close handlers on <m3e-dialog>/<m3e-sub-sheet>,
// and disallow gating <m3e-sub-sheet> mount on the same boolean bound to its .open prop.
for (const file of walkTs(SRC_DIR)) {
  const r = rel(file);
  if (!r.startsWith('src/cards/') && !r.startsWith('src/components/')) continue;
  const content = fs.readFileSync(file, 'utf8');
  const tagRe = /<(m3e-dialog|m3e-sub-sheet)\b([\s\S]*?)>/g;
  let tm;
  while ((tm = tagRe.exec(content)) !== null) {
    const tag = tm[1];
    const attrs = tm[2];
    const closeMatch = attrs.match(/@m3e-close=\$\{([\s\S]*?)\}/);
    if (closeMatch) {
      const handlerBody = closeMatch[1];
      if (/this\._\w+\s*=\s*(?:null|undefined|\[\]|''|"")/.test(handlerBody)) {
        const lineNo = content.slice(0, tm.index).split(/\r?\n/).length;
        violations.push(
          `[two-phase-close-no-premature-clear] ${r}:${lineNo} -> <${tag}> @m3e-close clears data state immediately; set only open = false and clear in @m3e-closed/@m3e-sub-closed`,
        );
      }
    }
    if (tag === 'm3e-sub-sheet') {
      const openProp = attrs.match(/\.open=\$\{\s*(this\._\w+)\s*\}/);
      if (openProp) {
        const openVar = openProp[1];
        const beforeLines = content.slice(0, tm.index).split(/\r?\n/).slice(-25).join('\n');
        const escaped = openVar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\$\\{\\s*${escaped}\\s*(?:&&|\\?)`).test(beforeLines)) {
          const lineNo = content.slice(0, tm.index).split(/\r?\n/).length;
          violations.push(
            `[two-phase-close-no-premature-clear] ${r}:${lineNo} -> <m3e-sub-sheet> mount is gated on ${openVar} which is also bound to .open; use a separate *Rendered/*Closing flag`,
          );
        }
      }
    }
  }
}

// Check 22 (BLOCKING): safe-area-preserved-on-dialog-states
// Ensure <m3e-dialog> uses classMap (never overwrites imperative is-fullscreen-sheet),
// and disallow literal pixel padding/padding-top on fullscreen/side-pane .m3e-dialog-surface rules without --m3e-safe-top.
const dialogPrimitiveFiles = [
  path.resolve(SRC_DIR, 'styles/m3e-tokens.ts'),
  path.resolve(SRC_DIR, 'components/m3e-dialog.ts'),
  path.resolve(SRC_DIR, 'components/m3e-sub-sheet.ts'),
];
for (const file of dialogPrimitiveFiles) {
  if (!fs.existsSync(file)) continue;
  const r = rel(file);
  const content = fs.readFileSync(file, 'utf8');
  if (r.endsWith('m3e-dialog.ts')) {
    if (/<dialog\b[^>]*\bclass=\$\{(?!classMap\()/.test(content)) {
      violations.push(
        `[safe-area-preserved-on-dialog-states] ${r} -> <dialog> must use classMap(...) so Lit re-renders never wipe imperative is-fullscreen-sheet`,
      );
    }
  }
  const stateSurfaceRe = /([^{}]*(?:\.is-fullscreen|\.has-side-pane)[^{}]*\.m3e-dialog-surface[^{}]*)\{([^}]*)\}/g;
  let sm;
  while ((sm = stateSurfaceRe.exec(content)) !== null) {
    const selector = sm[1].trim();
    const body = sm[2];
    if (
      (/\bpadding-top\s*:\s*\d+px\b/.test(body) || /\bpadding\s*:\s*\d+px\b/.test(body)) &&
      !/var\(--m3e-safe-top\)/.test(body)
    ) {
      const lineNo = content.slice(0, sm.index).split(/\r?\n/).length;
      violations.push(
        `[safe-area-preserved-on-dialog-states] ${r}:${lineNo} -> ${selector} overrides padding/padding-top with literal px without var(--m3e-safe-top)`,
      );
    }
  }
}

// Check 5: Runtime ripple clip guard in src/utils/m3e-press.ts
const pressUtilFile = path.join(SRC_DIR, 'utils', 'm3e-press.ts');
if (fs.existsSync(pressUtilFile)) {
  const content = fs.readFileSync(pressUtilFile, 'utf8');
  if (!content.includes('overflowX') || !content.includes('overflowY') || !content.includes("position !== 'static'")) {
    violations.push(
      `[ripple-clip-guard] src/utils/m3e-press.ts must verify position !== 'static' and overflow hidden/clip before appending .m3e-ripple`,
    );
  }
}

// Check 5b: Warn on legacy manual .m3e-side-pane-backdrop outside m3e-sub-sheet.ts
const warnings = [...rawDialogWarnings, ...safeAreaWarnings, ...asymmetricHeaderWarnings, ...verticalCenterWarnings];
for (const file of walkTs(SRC_DIR)) {
  const r = rel(file);
  if (r.endsWith('m3e-sub-sheet.ts') || r.endsWith('m3e-tokens.ts')) continue;
  const content = fs.readFileSync(file, 'utf8');
  if (/class=["'][^"']*m3e-side-pane-backdrop/.test(content)) {
    warnings.push(`[sub-sheet-migration] ${r} still uses manual .m3e-side-pane-backdrop (prefer <m3e-sub-sheet>)`);
  }
}

// Check 22: Universal card & editor contract guards
const EDITORS_DIR = path.join(SRC_DIR, 'editors');
const COMPONENTS_DIR = path.join(SRC_DIR, 'components');
const legacyFillForwardsCards = new Set(['m3e-history-card.ts']);

// 22a: Forbid document.documentElement/body.style.overflow outside src/utils/scroll-lock.ts
for (const file of walkTs(SRC_DIR)) {
  if (path.resolve(file) === scrollLockFile) continue;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    if (/document\.(?:documentElement|body)\.style\.overflow\b/.test(line)) {
      violations.push(
        `[no-direct-body-overflow] ${rel(file)}:${idx + 1} -> do not mutate documentElement/body.style.overflow outside src/utils/scroll-lock.ts`,
      );
    }
  });
}

// 22b: Forbid archetype="side-sheet" and fill: 'forwards' in .animate() inside src/cards/
if (fs.existsSync(CARDS_DIR)) {
  for (const file of walkTs(CARDS_DIR)) {
    const base = path.basename(file);
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      if (/archetype\s*=\s*["']side-sheet["']/.test(line)) {
        violations.push(
          `[no-side-sheet-archetype] ${rel(file)}:${idx + 1} -> archetype="side-sheet" is forbidden in cards (use archetype="single" or "fullscreen")`,
        );
      }
      if (/fill\s*:\s*['"]forwards['"]/.test(line)) {
        if (legacyFillForwardsCards.has(base)) {
          warnings.push(
            `[no-waapi-fill-forwards] ${rel(file)}:${idx + 1} -> legacy WAAPI fill: 'forwards' (remove when revising this card)`,
          );
        } else {
          violations.push(
            `[no-waapi-fill-forwards] ${rel(file)}:${idx + 1} -> WAAPI fill: 'forwards' is forbidden in src/cards/`,
          );
        }
      }
    });
  }
}

// 22c: Forbid native window.confirm() / confirm() in src/cards/ and src/editors/
for (const dir of [CARDS_DIR, EDITORS_DIR]) {
  for (const file of walkTs(dir)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      if (/(?:^|[^\w.$])(?:window\.)?confirm\s*\(/.test(line)) {
        violations.push(
          `[no-native-confirm] ${rel(file)}:${idx + 1} -> use <m3e-confirm-dialog> instead of native confirm()`,
        );
      }
    });
  }
}

// 22d: Portal-safety warning for ResizeObserver in src/components/ and src/cards/ without connectedCallback handling
for (const dir of [COMPONENTS_DIR, CARDS_DIR]) {
  for (const file of walkTs(dir)) {
    const content = fs.readFileSync(file, 'utf8');
    if (!/\bnew\s+ResizeObserver\b/.test(content)) continue;
    const hasConnectedReattach =
      /connectedCallback\s*\(\s*\)[^{]*\{[\s\S]{0,600}(?:ResizeObserver|_attachResizeObserver|_setupResizeObserver|_observe|_ro\b|_initRo)/m.test(
        content,
      );
    if (!hasConnectedReattach) {
      warnings.push(
        `[resize-observer-portal-safety] ${rel(file)} -> instantiates ResizeObserver without explicit connectedCallback() re-attach (verify portal safety when inside <m3e-dialog>)`,
      );
    }
  }
}

// Check 6: Bundle budget summary
if (fs.existsSync(DIST_DIR)) {
  const files = fs.readdirSync(DIST_DIR).filter((f) => f.endsWith('.js'));
  const mainFile =
    files.find((f) => f === 'index.js') ??
    files.find((f) => /^index-.*\.js$/.test(f)) ??
    files.find((f) => f === 'm3e-cards.js');
  if (mainFile) {
    const buf = fs.readFileSync(path.join(DIST_DIR, mainFile));
    const rawKb = buf.length / 1024;
    const gzipKb = zlib.gzipSync(buf).length / 1024;
    console.log(
      `Bundle: dist/${mainFile} -> ${rawKb.toFixed(2)} kB raw | ${gzipKb.toFixed(2)} kB gzip (${files.length} JS chunks)`,
    );
    if (rawKb > 1600) {
      warnings.push(`[bundle-budget] ${mainFile} raw size ${rawKb.toFixed(2)} kB exceeds 1600 kB budget`);
    }
    if (gzipKb > 380) {
      warnings.push(`[bundle-budget] ${mainFile} gzip size ${gzipKb.toFixed(2)} kB exceeds 380 kB budget`);
    }
  } else {
    warnings.push('[bundle-budget] no main JS chunk found in dist/');
  }
} else {
  warnings.push('[bundle-budget] dist/ not found (run npm run build first)');
}

for (const w of warnings) {
  console.warn(`WARN: ${w}`);
}

if (violations.length > 0) {
  console.error(`M3E Audit FAILED (${violations.length} violation${violations.length === 1 ? '' : 's'}):`);
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log('M3E Audit PASSED (0 violations).');

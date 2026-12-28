import { execSync } from 'node:child_process';

export const FROZEN_CORE = [
  'src/components/m3e-dialog.ts',
  'src/components/m3e-sub-sheet.ts',
  'src/components/m3e-popup-header.ts',
  'src/components/m3e-linear-progress.ts',
  'src/components/m3e-media-popup.ts',
  'src/utils/dialog-motion.ts',
  'src/utils/sheet-detents.ts',
  'src/utils/scroll-lock.ts',
  'src/utils/m3e-press.ts',
];

function getModifiedFiles() {
  const unstaged = execSync('git diff --name-only HEAD', { encoding: 'utf8' });
  const staged = execSync('git diff --cached --name-only HEAD', { encoding: 'utf8' });
  const set = new Set();
  for (const line of `${unstaged}\n${staged}`.split(/\r?\n/)) {
    const trimmed = line.trim().replaceAll('\\', '/');
    if (trimmed) set.add(trimmed);
  }
  return Array.from(set);
}

const modified = getModifiedFiles();
const frozenSet = new Set(FROZEN_CORE);
const touched = modified.filter((f) => frozenSet.has(f));

if (touched.length > 0) {
  if (process.env.ALLOW_CORE_EDIT === '1') {
    console.warn(
      `FROZEN CORE WARNING (ALLOW_CORE_EDIT=1 override active): ${touched.length} protected file(s) modified:`,
    );
    for (const f of touched) console.warn(`  - ${f}`);
    process.exit(0);
  }
  console.error(`FROZEN CORE CHECK FAILED (${touched.length} protected file${touched.length === 1 ? '' : 's'} touched):`);
  for (const f of touched) {
    console.error(`  - ${f}`);
  }
  console.error(
    'Do not modify FROZEN CORE files without explicit user permission. Revert them or re-run with ALLOW_CORE_EDIT=1 only when explicitly authorized.',
  );
  process.exit(1);
}

console.log('FROZEN CORE CHECK PASSED (0 protected files touched)');

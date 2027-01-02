import '../components/m3e-date-picker';
import '../components/m3e-time-picker';
import type { M3EDatePicker } from '../components/m3e-date-picker';
import type { M3ETimePicker } from '../components/m3e-time-picker';

export interface OpenDatePickerOptions {
  value?: string;
  minDate?: string;
  maxDate?: string;
  locale?: 'it' | 'en';
  confirmLabel?: string;
}

export interface OpenTimePickerOptions {
  value?: string;
  locale?: 'it' | 'en';
  confirmLabel?: string;
}

export interface OpenDateTimePickerOptions {
  date?: string;
  time?: string;
  minDate?: string;
  maxDate?: string;
  locale?: 'it' | 'en';
}

/**
 * Opens the shared fixed-width 328px M3 Date Picker modal and resolves with
 * `YYYY-MM-DD` on confirm or `null` on cancel.
 */
export function openM3EDatePicker(opts: OpenDatePickerOptions = {}): Promise<string | null> {
  return new Promise((resolve) => {
    const el = document.createElement('m3e-date-picker') as M3EDatePicker;
    if (opts.value) el.value = opts.value;
    if (opts.minDate) el.minDate = opts.minDate;
    if (opts.maxDate) el.maxDate = opts.maxDate;
    el.locale = opts.locale ?? 'it';
    if (opts.confirmLabel) el.confirmLabel = opts.confirmLabel;

    let result: string | null = null;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      el.open = false;
      window.setTimeout(() => el.remove(), 0);
      resolve(result);
    };

    el.addEventListener('m3e-date-change', (e: Event) => {
      result = (e as CustomEvent<{ value: string }>).detail?.value ?? null;
    });
    el.addEventListener('m3e-close', finish, { once: true });

    document.body.appendChild(el);
    el.open = true;
  });
}

/**
 * Opens the shared fixed-width 328px M3 Time Picker modal (wrapping `<m3e-clock-picker>`)
 * and resolves with `HH:MM` on confirm or `null` on cancel.
 */
export function openM3ETimePicker(opts: OpenTimePickerOptions = {}): Promise<string | null> {
  return new Promise((resolve) => {
    const el = document.createElement('m3e-time-picker') as M3ETimePicker;
    if (opts.value) el.value = opts.value;
    el.locale = opts.locale ?? 'it';
    if (opts.confirmLabel) el.confirmLabel = opts.confirmLabel;

    let result: string | null = null;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      el.open = false;
      window.setTimeout(() => el.remove(), 0);
      resolve(result);
    };

    el.addEventListener('m3e-time-change', (e: Event) => {
      result = (e as CustomEvent<{ value: string }>).detail?.value ?? null;
    });
    el.addEventListener('m3e-close', finish, { once: true });

    document.body.appendChild(el);
    el.open = true;
  });
}

/**
 * Sequential 2-step Date -> Time picker helper.
 * Opens Date Picker first ("Next"/"Avanti"); on confirm immediately opens Time Picker ("OK").
 * Cancelling either step aborts and resolves `null` without modifying the caller's value.
 */
export async function openM3EDateTimePicker(
  opts: OpenDateTimePickerOptions = {},
): Promise<{ date: string; time: string } | null> {
  const locale = opts.locale ?? 'it';
  const date = await openM3EDatePicker({
    value: opts.date,
    minDate: opts.minDate,
    maxDate: opts.maxDate,
    locale,
    confirmLabel: locale === 'it' ? 'Avanti' : 'Next',
  });
  if (!date) return null;

  const time = await openM3ETimePicker({
    value: opts.time || '09:00',
    locale,
    confirmLabel: 'OK',
  });
  if (!time) return null;

  return { date, time };
}

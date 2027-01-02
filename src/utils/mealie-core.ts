import type { HomeAssistant, M3EMealieCardConfig } from '../types/home-assistant';

export const MEALIE_DOMAIN = 'mealie';
export const MEALIE_ENTRY_TYPES = [
  'breakfast',
  'lunch',
  'dinner',
  'side',
  'dessert',
  'drink',
  'snack',
] as const;
export type MealieEntryType = (typeof MEALIE_ENTRY_TYPES)[number];

export interface MealieRecipeTag {
  tag_id?: string;
  name: string;
  slug: string;
}

export interface MealieRecipeCategory {
  category_id?: string;
  name: string;
  slug: string;
}

export interface MealieRecipeUnit {
  unit_id?: string;
  name?: string;
  plural_name?: string | null;
  abbreviation?: string | null;
  plural_abbreviation?: string | null;
  use_abbreviation?: boolean;
}

export interface MealieRecipeFood {
  food_id?: string;
  name: string;
}

export interface MealieRecipeIngredient {
  note?: string | null;
  title?: string | null;
  display?: string | null;
  quantity?: number | null;
  unit?: MealieRecipeUnit | string | null;
  food?: MealieRecipeFood | null;
  reference_id?: string;
  original_text?: string | null;
}

export interface MealieRecipeInstruction {
  text?: string;
  title?: string | null;
  instruction_id?: string;
  ingredient_references?: string[];
}

export interface MealieRecipeNote {
  title?: string | null;
  text?: string | null;
}

export interface MealieRecipe {
  recipe_id?: string;
  id?: string;
  name: string;
  slug: string;
  description?: string | null;
  rating?: number | null;
  recipe_servings?: number | null;
  recipe_yield_quantity?: number | null;
  recipe_yield?: string | null;
  original_url?: string | null;
  orgURL?: string | null;
  image?: string | null;
  total_time?: string | null;
  prep_time?: string | null;
  perform_time?: string | null;
  total_time_seconds?: number | null;
  prep_time_seconds?: number | null;
  perform_time_seconds?: number | null;
  tags?: MealieRecipeTag[];
  categories?: MealieRecipeCategory[];
  ingredients?: MealieRecipeIngredient[];
  instructions?: MealieRecipeInstruction[];
  notes?: MealieRecipeNote[];
}

export interface StepDurationMatch {
  seconds: number;
  label: string;
}

// --- Auto-Discovery & HA Service Calls (100% compatible with domodom30/mealie-card) ---

const entryIdCache = new WeakMap<object, string>();
const recipeDetailCache = new Map<string, MealieRecipe>();

export function invalidateMealieCache(): void {
  recipeDetailCache.clear();
}

export async function resolveMealieConfigEntryId(
  hass: HomeAssistant | undefined,
  explicitId?: string,
): Promise<string> {
  if (explicitId && explicitId.trim()) return explicitId.trim();
  if (!hass) throw new Error('Home Assistant not available');
  const cached = entryIdCache.get(hass as object);
  if (cached) return cached;

  if (typeof hass.callWS === 'function') {
    const entries = await hass.callWS<Array<{ entry_id: string; state?: string }>>({
      type: 'config_entries/get',
      domain: MEALIE_DOMAIN,
    });
    if (Array.isArray(entries) && entries.length > 0) {
      const picked = (entries.find((e) => e.state === 'loaded') ?? entries[0]).entry_id;
      if (picked) {
        entryIdCache.set(hass as object, picked);
        return picked;
      }
    }
  }
  throw new Error('Mealie integration not configured');
}

type CallServiceExtended = (
  domain: string,
  service: string,
  serviceData?: Record<string, unknown>,
  target?: Record<string, unknown>,
  notifyOnError?: boolean,
  returnResponse?: boolean,
) => Promise<{ response?: unknown } | void>;

async function callMealieService<T>(
  hass: HomeAssistant,
  service: string,
  serviceData: Record<string, unknown>,
  configEntryId?: string,
  returnResponse = false,
): Promise<T | null> {
  const entryId = await resolveMealieConfigEntryId(hass, configEntryId);
  const fn = hass.callService as unknown as CallServiceExtended;
  const res = await fn.call(
    hass,
    MEALIE_DOMAIN,
    service,
    { config_entry_id: entryId, ...serviceData },
    undefined,
    false,
    returnResponse || undefined,
  );
  if (!returnResponse) return null;
  const unwrapped = (res as { response?: T } | undefined)?.response ?? (res as T | undefined);
  return (unwrapped ?? null) as T | null;
}

export async function fetchMealieRecipes(
  hass: HomeAssistant,
  options: { configEntryId?: string; resultLimit?: number; search?: string } = {},
): Promise<MealieRecipe[]> {
  const payload: Record<string, unknown> = {
    result_limit: options.resultLimit ?? 250,
  };
  if (options.search?.trim()) {
    payload.search_terms = options.search.trim();
  }
  const resp = await callMealieService<{ recipes?: { items?: MealieRecipe[] } }>(
    hass,
    'get_recipes',
    payload,
    options.configEntryId,
    true,
  );
  return Array.isArray(resp?.recipes?.items) ? resp!.recipes!.items! : [];
}

export async function fetchMealieRecipeDetail(
  hass: HomeAssistant,
  slugOrId: string,
  configEntryId?: string,
  forceRefresh = false,
): Promise<MealieRecipe | null> {
  const cacheKey = `${configEntryId || 'auto'}::${slugOrId}`;
  if (!forceRefresh && recipeDetailCache.has(cacheKey)) {
    return recipeDetailCache.get(cacheKey)!;
  }
  const resp = await callMealieService<{ recipe?: MealieRecipe }>(
    hass,
    'get_recipe',
    { recipe_id: slugOrId },
    configEntryId,
    true,
  );
  const recipe = resp?.recipe ?? null;
  if (recipe) recipeDetailCache.set(cacheKey, recipe);
  return recipe;
}

export async function importMealieRecipeUrl(
  hass: HomeAssistant,
  url: string,
  configEntryId?: string,
): Promise<MealieRecipe | null> {
  const cleanUrl = url.trim();
  if (!cleanUrl) throw new Error('Missing URL');
  const resp = await callMealieService<{ recipe?: MealieRecipe }>(
    hass,
    'import_recipe',
    { url: cleanUrl, include_tags: true },
    configEntryId,
    true,
  );
  invalidateMealieCache();
  return resp?.recipe ?? null;
}

export interface MealieMealplanEntry {
  entry_id?: number | string;
  mealplan_id?: number | string;
  id?: number | string;
  entry_date?: string;
  date?: string;
  entry_type?: MealieEntryType | string;
  title?: string | null;
  description?: string | null;
  recipe?: MealieRecipe | null;
  recipe_id?: string | null;
}

export function getMealieMealplanEntryId(
  entry: MealieMealplanEntry | null | undefined,
): string | number | undefined {
  if (!entry) return undefined;
  return entry.entry_id ?? entry.mealplan_id ?? entry.id;
}

export function hasMealieService(hass: HomeAssistant | undefined, service: string): boolean {
  const services = (hass as unknown as { services?: Record<string, Record<string, unknown>> })
    ?.services;
  return Boolean(services?.[MEALIE_DOMAIN]?.[service]);
}

export function isMealieCalendarEntity(
  hass: HomeAssistant | undefined,
  entityId: string,
): boolean {
  if (!hass || !entityId.startsWith('calendar.')) return false;
  const regEntry = (hass as unknown as { entities?: Record<string, { platform?: string }> })
    .entities?.[entityId];
  if (regEntry?.platform === MEALIE_DOMAIN) return true;
  if (
    (hasMealieService(hass, 'get_mealplan') || hasMealieService(hass, 'delete_mealplan')) &&
    /mealie/i.test(entityId)
  ) {
    return true;
  }
  return false;
}

export function inferMealieEntryTypeFromEntity(
  entityId: string,
  friendlyName?: string,
): MealieEntryType | undefined {
  const hay = `${entityId} ${friendlyName ?? ''}`.toLowerCase();
  if (/\b(breakfast|colazione)\b/.test(hay) || hay.includes('breakfast') || hay.includes('colazione')) {
    return 'breakfast';
  }
  if (/\b(lunch|pranzo)\b/.test(hay) || hay.includes('lunch') || hay.includes('pranzo')) {
    return 'lunch';
  }
  if (/\b(dinner|cena)\b/.test(hay) || hay.includes('dinner') || hay.includes('cena')) {
    return 'dinner';
  }
  if (/\b(side|contorno)\b/.test(hay) || hay.includes('side') || hay.includes('contorno')) {
    return 'side';
  }
  if (hay.includes('dessert') || hay.includes('dolce')) return 'dessert';
  if (hay.includes('drink') || hay.includes('bevanda')) return 'drink';
  if (hay.includes('snack') || hay.includes('spuntino')) return 'snack';
  return undefined;
}

export function matchMealieMealplanEntry(
  entries: readonly MealieMealplanEntry[],
  criteria: {
    dateKey: string;
    title: string;
    entityId: string;
    friendlyName?: string;
  },
): MealieMealplanEntry | null {
  if (!entries.length || !criteria.dateKey) return null;
  const norm = (s: string | null | undefined) =>
    (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const targetTitle = norm(criteria.title);
  const inferredType = inferMealieEntryTypeFromEntity(criteria.entityId, criteria.friendlyName);

  const sameDate = entries.filter((e) => {
    const d = (e.entry_date || e.date || '').slice(0, 10);
    return d === criteria.dateKey;
  });
  if (sameDate.length === 0) return null;

  const byType = inferredType
    ? sameDate.filter((e) => norm(String(e.entry_type ?? '')) === inferredType)
    : sameDate;
  const pool = byType.length > 0 ? byType : sameDate;

  const exact = pool.find((e) => {
    const recName = norm(e.recipe?.name);
    const entryTitle = norm(e.title);
    return (recName && recName === targetTitle) || (entryTitle && entryTitle === targetTitle);
  });
  if (exact) return exact;

  const partial = pool.find((e) => {
    const recName = norm(e.recipe?.name);
    const entryTitle = norm(e.title);
    return (
      (recName && (targetTitle.includes(recName) || recName.includes(targetTitle))) ||
      (entryTitle && (targetTitle.includes(entryTitle) || entryTitle.includes(targetTitle)))
    );
  });
  if (partial) return partial;

  return pool.length === 1 ? pool[0] : null;
}

export async function fetchMealieMealplan(
  hass: HomeAssistant,
  options: { startDate?: string; endDate?: string; configEntryId?: string } = {},
): Promise<MealieMealplanEntry[]> {
  const payload: Record<string, unknown> = {};
  if (options.startDate) payload.start_date = options.startDate;
  if (options.endDate) payload.end_date = options.endDate;
  const resp = await callMealieService<{ mealplan?: MealieMealplanEntry[] }>(
    hass,
    'get_mealplan',
    payload,
    options.configEntryId,
    true,
  );
  return Array.isArray(resp?.mealplan) ? resp!.mealplan! : [];
}

export async function setMealieMealplan(
  hass: HomeAssistant,
  options: {
    date: string;
    entryType: MealieEntryType;
    recipeId?: string;
    noteTitle?: string;
    noteText?: string;
    configEntryId?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    date: options.date,
    entry_type: options.entryType,
  };
  if (options.recipeId) payload.recipe_id = options.recipeId;
  if (options.noteTitle?.trim()) payload.note_title = options.noteTitle.trim();
  if (options.noteText?.trim()) payload.note_text = options.noteText.trim();
  await callMealieService(hass, 'set_mealplan', payload, options.configEntryId, false);
}

export async function updateMealieMealplan(
  hass: HomeAssistant,
  options: {
    entryId: number | string;
    date: string;
    entryType: MealieEntryType;
    recipeId?: string;
    noteTitle?: string;
    noteText?: string;
    configEntryId?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    entry_id: options.entryId,
    date: options.date,
    entry_type: options.entryType,
  };
  if (options.recipeId) payload.recipe_id = options.recipeId;
  if (options.noteTitle?.trim()) payload.note_title = options.noteTitle.trim();
  if (options.noteText?.trim()) payload.note_text = options.noteText.trim();
  await callMealieService(hass, 'update_mealplan', payload, options.configEntryId, false);
}

export async function deleteMealieMealplan(
  hass: HomeAssistant,
  entryId: number | string,
  configEntryId?: string,
): Promise<void> {
  await callMealieService(
    hass,
    'delete_mealplan',
    { entry_id: entryId },
    configEntryId,
    false,
  );
}

export async function addRecipeToMealplanToday(
  hass: HomeAssistant,
  recipeId: string,
  entryType: MealieEntryType = 'dinner',
  configEntryId?: string,
): Promise<void> {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  await setMealieMealplan(hass, { date, entryType, recipeId, configEntryId });
}

export function resolveDefaultShoppingListEntity(
  hass: HomeAssistant | undefined,
  configuredEntity?: string,
): string | undefined {
  if (configuredEntity && configuredEntity.trim()) return configuredEntity.trim();
  const states = hass?.states;
  if (!states) return undefined;
  const todoIds = Object.keys(states).filter((id) => id.startsWith('todo.'));
  if (todoIds.length === 0) return undefined;
  const preferred = todoIds.find((id) => /spesa|shop|grocer|mealie/i.test(id));
  return preferred ?? todoIds[0];
}

export async function addIngredientsToShoppingList(
  hass: HomeAssistant,
  recipe: MealieRecipe,
  options: {
    configEntryId?: string;
    shoppingListId?: string;
    shoppingListEntity?: string;
    scale?: number;
    lang?: string;
    checkedIndices?: ReadonlySet<number>;
  },
): Promise<number> {
  const rid = recipe.recipe_id || recipe.id || recipe.slug;
  const mealieServices = (
    hass as unknown as { services?: Record<string, Record<string, unknown>> }
  ).services?.[MEALIE_DOMAIN];
  if (options.shoppingListId && rid && mealieServices?.add_recipe_to_shopping_list) {
    await callMealieService(
      hass,
      'add_recipe_to_shopping_list',
      {
        shopping_list_id: options.shoppingListId,
        recipe_id: rid,
        ...(options.scale && options.scale !== 1 ? { quantity: options.scale } : {}),
      },
      options.configEntryId,
      false,
    );
    return (recipe.ingredients ?? []).length;
  }
  const targetEntity = resolveDefaultShoppingListEntity(hass, options.shoppingListEntity);
  if (targetEntity) {
    const scale = options.scale ?? 1;
    const lang = options.lang ?? 'it';
    const ings = recipe.ingredients ?? [];
    const checked = options.checkedIndices;
    const filtered =
      checked && checked.size > 0 && checked.size < ings.length
        ? ings.filter((_, idx) => !checked.has(idx))
        : ings;
    let added = 0;
    for (const ing of filtered) {
      const summary = formatIngredientText(ing, scale, true, lang).trim();
      if (!summary) continue;
      await hass.callService('todo', 'add_item', {
        entity_id: targetEntity,
        item: summary,
      });
      added += 1;
    }
    return added;
  }
  return 0;
}

// --- Image & External URL Helpers ---

export function buildMealieImageUrl(
  recipe: Pick<MealieRecipe, 'recipe_id' | 'id' | 'slug' | 'image'>,
  config: Pick<M3EMealieCardConfig, 'image_url' | 'url'> | undefined,
  variant: 'min' | 'original' = 'min',
): string | null {
  const rawImg = recipe.image?.trim();
  if (rawImg && (rawImg.startsWith('http://') || rawImg.startsWith('https://') || rawImg.startsWith('/') || rawImg.startsWith('data:'))) {
    return rawImg;
  }
  const baseRaw = (config?.image_url || config?.url || '').trim().replace(/\/+$/, '');
  if (!baseRaw) return null;
  const file = variant === 'original' ? 'original.webp' : 'min-original.webp';
  const rid = recipe.recipe_id || recipe.id || recipe.slug;
  if (!rid) return null;
  if (baseRaw.startsWith('/')) {
    return `${baseRaw}/${encodeURIComponent(rid)}/images/${file}`;
  }
  return `${baseRaw}/api/media/recipes/${encodeURIComponent(rid)}/images/${file}`;
}

export function buildMealieRecipeWebUrl(
  recipe: Pick<MealieRecipe, 'slug'>,
  config: Pick<M3EMealieCardConfig, 'url' | 'mealie_group_slug'> | undefined,
): string | null {
  const base = (config?.url || '').trim().replace(/\/+$/, '');
  if (!base || !recipe.slug) return null;
  const group = (config?.mealie_group_slug || 'home').trim();
  return `${base}/g/${encodeURIComponent(group)}/r/${encodeURIComponent(recipe.slug)}`;
}

// --- Time Parsing & Formatting ---

function parseIsoOrTextSeconds(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // ISO-8601 duration: PT1H20M, PT45M, P0DT1H30M
  const iso = s.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (iso && (iso[1] || iso[2] || iso[3] || iso[4])) {
    const days = Number(iso[1] || 0);
    const hrs = Number(iso[2] || 0);
    const mins = Number(iso[3] || 0);
    const secs = Number(iso[4] || 0);
    const total = days * 86400 + hrs * 3600 + mins * 60 + secs;
    return total > 0 ? total : null;
  }

  // Human text: "1 h 20 min", "45 minutes", "30 minuti", "1 ora 15 min"
  let total = 0;
  const hMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:ore|ora|hours?|hrs?|h)\b/i);
  const mMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:minuti|minuto|minutes?|mins?|m)\b/i);
  if (hMatch) total += Number(hMatch[1].replace(',', '.')) * 3600;
  if (mMatch) total += Number(mMatch[1].replace(',', '.')) * 60;
  if (total > 0) return Math.round(total);

  // Bare number -> minutes
  if (/^\d+$/.test(s)) return Number(s) * 60;
  return null;
}

export function parseMealieDurationSeconds(
  seconds: number | null | undefined,
  rawText: string | null | undefined,
): number {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
    return Math.round(seconds);
  }
  return parseIsoOrTextSeconds(rawText) ?? 0;
}

export function formatMealieDuration(
  seconds: number | null | undefined,
  rawText: string | null | undefined,
  compact = false,
): string {
  const secs =
    typeof seconds === 'number' && seconds > 0 ? seconds : parseIsoOrTextSeconds(rawText);
  if (!secs || secs <= 0) return rawText?.trim() || '';
  const totalMins = Math.max(1, Math.round(secs / 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (compact) {
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

// --- Servings & Ingredient Scaling ---

export function getRecipeBaseServings(recipe: MealieRecipe | null | undefined): number {
  if (!recipe) return 1;
  if (typeof recipe.recipe_servings === 'number' && recipe.recipe_servings > 0) {
    return recipe.recipe_servings;
  }
  if (typeof recipe.recipe_yield_quantity === 'number' && recipe.recipe_yield_quantity > 0) {
    return recipe.recipe_yield_quantity;
  }
  const m = recipe.recipe_yield?.trim().match(/^(\d+(?:[.,]\d+)?)/);
  if (m) {
    const n = Number(m[1].replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 1;
}

const FRACTIONS: readonly [number, string][] = [
  [0.125, '⅛'],
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.375, '⅜'],
  [0.5, '½'],
  [0.625, '⅝'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
  [0.875, '⅞'],
];

export function formatScaledQuantity(n: number, lang = 'it'): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  const whole = Math.floor(n);
  const dec = n - whole;
  if (dec < 0.02) return String(whole);
  if (1 - dec < 0.02) return String(whole + 1);
  const frac = FRACTIONS.find(([v]) => Math.abs(dec - v) < 0.02);
  if (frac) return whole > 0 ? `${whole} ${frac[1]}` : frac[1];
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2, useGrouping: false }).format(n);
}

function resolveUnitLabel(unit: MealieRecipeUnit | string | null | undefined): string {
  if (!unit) return '';
  if (typeof unit === 'string') {
    const trimmed = unit.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as MealieRecipeUnit;
        if (parsed.use_abbreviation && parsed.abbreviation) return parsed.abbreviation;
        return parsed.name || '';
      } catch {
        const nameMatch = trimmed.match(/['"]name['"]\s*:\s*'([^']*)'/);
        return nameMatch?.[1] ?? '';
      }
    }
    return trimmed;
  }
  if (unit.use_abbreviation && unit.abbreviation) return unit.abbreviation;
  return unit.name || '';
}

const UNICODE_FRACTION_VALUES: Record<string, number> = {
  '⅛': 0.125,
  '¼': 0.25,
  '⅓': 1 / 3,
  '⅜': 0.375,
  '½': 0.5,
  '⅝': 0.625,
  '⅔': 2 / 3,
  '¾': 0.75,
  '⅞': 0.875,
};

/**
 * Scales a leading textual quantity in unparsed ingredient strings such as:
 * - "3 cucchiai di okara di soia"
 * - "1,5 cucchiai di olio"
 * - "1/2 bicchiere di latte"
 * - "1 1/2 tazze di acqua"
 * - "250g di farina"
 * Leaves non-quantified items ("Tritatutto", "Sale q.b.") untouched.
 */
export function scaleLeadingQuantityText(raw: string, scale = 1, lang = 'it'): string {
  const trimmed = raw.trim();
  if (!trimmed || !Number.isFinite(scale) || scale <= 0 || Math.abs(scale - 1) < 0.0001) {
    return trimmed;
  }

  // 1. Mixed fraction: "1 1/2 ..."
  const mixed = trimmed.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)([\s\S]*)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    if (den > 0) {
      const val = Number(mixed[1]) + Number(mixed[2]) / den;
      return `${formatScaledQuantity(val * scale, lang)}${mixed[4]}`;
    }
  }

  // 2. Simple fraction: "1/2 ..."
  const frac = trimmed.match(/^(\d+)\s*\/\s*(\d+)([\s\S]*)$/);
  if (frac) {
    const den = Number(frac[2]);
    if (den > 0) {
      const val = Number(frac[1]) / den;
      return `${formatScaledQuantity(val * scale, lang)}${frac[3]}`;
    }
  }

  // 3. Unicode fraction: "½ ..." or "1 ½ ..."
  const ufrac = trimmed.match(/^(?:(\d+)\s*)?([⅛¼⅓⅜½⅝⅔¾⅞])([\s\S]*)$/);
  if (ufrac) {
    const whole = ufrac[1] ? Number(ufrac[1]) : 0;
    const fVal = UNICODE_FRACTION_VALUES[ufrac[2]] ?? 0;
    const val = whole + fVal;
    if (val > 0) {
      return `${formatScaledQuantity(val * scale, lang)}${ufrac[3]}`;
    }
  }

  // 4. Integer or decimal (supports '.' and ',', attached or spaced units like "250g" or "3 cucchiai")
  const num = trimmed.match(/^(\d+(?:[.,]\d+)?)([\s\S]*)$/);
  if (num) {
    const rest = num[2];
    // Avoid scaling things like "1° passo" or bare numbers followed by ':' (ratios/times)
    if (rest && !/^[\s\p{L}]/u.test(rest)) {
      return trimmed;
    }
    const val = Number(num[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) {
      return `${formatScaledQuantity(val * scale, lang)}${rest}`;
    }
  }

  return trimmed;
}

export function formatIngredientText(
  ing: MealieRecipeIngredient,
  scale = 1,
  appendNote = true,
  lang = 'it',
): string {
  const hasQty = typeof ing.quantity === 'number' && Number.isFinite(ing.quantity) && ing.quantity > 0;
  const unitStr = resolveUnitLabel(ing.unit);
  const foodName = ing.food?.name?.trim() || '';

  if (!hasQty) {
    const rawFallback = (ing.display || ing.note || ing.original_text || '').trim();
    if (!foodName) {
      return scaleLeadingQuantityText(rawFallback, scale, lang);
    }
    const core = [unitStr, foodName].filter(Boolean).join(' ');
    const note = ing.note?.trim();
    if (appendNote && note && !core.toLowerCase().includes(note.toLowerCase())) {
      return scaleLeadingQuantityText(`${core} (${note})`, scale, lang);
    }
    return scaleLeadingQuantityText(core || rawFallback, scale, lang);
  }

  const qtyStr = formatScaledQuantity((ing.quantity as number) * scale, lang);
  const core = [qtyStr, unitStr, foodName].filter(Boolean).join(' ');
  const note = ing.note?.trim();
  if (appendNote && note && !core.toLowerCase().includes(note.toLowerCase())) {
    return `${core} (${note})`;
  }
  return core;
}

// --- Cooking Mode Step Duration Extraction & Countdown ---

export function extractStepDurations(text: string | null | undefined): StepDurationMatch[] {
  if (!text) return [];
  const re =
    /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(ore|ora|hours?|hrs?|h|minuti|minuto|minutes?|mins?|min|secondi|secondo|seconds?|secs?)\b/gi;
  const out: StepDurationMatch[] = [];
  const seen = new Set<number>();

  for (const m of text.matchAll(re)) {
    const numStr = (m[2] || m[1]).replace(',', '.');
    const val = Number(numStr);
    if (!Number.isFinite(val) || val <= 0) continue;
    const unit = m[3].toLowerCase();
    let secs = 0;
    if (/^(ore|ora|hour|hr|h)/.test(unit)) secs = Math.round(val * 3600);
    else if (/^(min)/.test(unit)) secs = Math.round(val * 60);
    else secs = Math.round(val);
    if (secs <= 0 || secs > 24 * 3600 || seen.has(secs)) continue;
    seen.add(secs);
    out.push({ seconds: secs, label: m[0].trim() });
  }
  return out;
}

export function formatCookCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function playSoftTimerChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.18);
      gain.gain.setValueAtTime(0.0001, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.38);
    });
    window.setTimeout(() => void ctx.close(), 900);
  } catch {
    // Ignore autoplay / unsupported audio context
  }
}

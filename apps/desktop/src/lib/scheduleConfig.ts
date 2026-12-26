import type { Constraint, PairSlotConfig } from '../stores/useDataStore';

export type ShiftNumber = 1 | 2;

export interface ShiftPairSlots {
  1: PairSlotConfig[];
  2: PairSlotConfig[];
}

export const SCHEDULE_DAY_LABELS = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
] as const;

export const SCHEDULE_DAY_SHORT = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'] as const;

/** Default 4 × 80-minute pairs starting at 08:00 (10-minute breaks). */
export const DEFAULT_PARA_SLOTS: PairSlotConfig[] = [
  { start: '08:00', end: '09:20' },
  { start: '09:30', end: '10:50' },
  { start: '11:00', end: '12:20' },
  { start: '12:30', end: '13:50' },
];

/** Standard Uzbekistan college/university preset: 4 × 80-minute pairs starting at 08:30. */
export const PRESET_0830_PARA_SLOTS: PairSlotConfig[] = [
  { start: '08:30', end: '09:50' },
  { start: '10:00', end: '11:20' },
  { start: '11:30', end: '12:50' },
  { start: '13:00', end: '14:20' },
];

/** Example 2-smena preset: 4 × 80-minute pairs starting at 14:00 (5-minute breaks). */
export const DEFAULT_SHIFT2_PARA_SLOTS: PairSlotConfig[] = [
  { start: '14:00', end: '15:20' },
  { start: '15:25', end: '16:45' },
  { start: '16:50', end: '18:10' },
  { start: '18:15', end: '19:35' },
];

export const DEFAULT_PAIRS_PER_DAY = DEFAULT_PARA_SLOTS.length; // 4

export const MIN_PAIRS_PER_DAY = 1;
export const MAX_PAIRS_PER_DAY = 8;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeShift(shift?: number | null): ShiftNumber {
  return shift === 2 ? 2 : 1;
}

export function isShift2Configured(shiftPairSlots?: Partial<ShiftPairSlots> | null): boolean {
  return Array.isArray(shiftPairSlots?.[2]) && shiftPairSlots[2].length > 0;
}

/** Normalize persisted/legacy shiftPairSlots: migrates legacy `pairSlots` into shift 1. */
export function normalizeShiftPairSlots(
  rawShiftPairSlots?: Partial<ShiftPairSlots> | Record<string, PairSlotConfig[]> | null,
  legacyPairSlots?: PairSlotConfig[] | null
): ShiftPairSlots {
  const map = rawShiftPairSlots as Record<string | number, PairSlotConfig[] | undefined> | null | undefined;
  const raw1 = map?.[1] ?? map?.['1'];
  const raw2 = map?.[2] ?? map?.['2'];
  const shift1 =
    Array.isArray(raw1) && raw1.length > 0
      ? raw1.map((s) => ({ start: s.start, end: s.end }))
      : Array.isArray(legacyPairSlots) && legacyPairSlots.length > 0
        ? legacyPairSlots.map((s) => ({ start: s.start, end: s.end }))
        : DEFAULT_PARA_SLOTS.map((s) => ({ ...s }));
  const shift2 =
    Array.isArray(raw2) && raw2.length > 0
      ? raw2.map((s) => ({ start: s.start, end: s.end }))
      : [];
  return { 1: shift1, 2: shift2 };
}

export function normalizeGroupPairSlots(
  raw?: Record<string, PairSlotConfig[]> | null
): Record<string, PairSlotConfig[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, PairSlotConfig[]> = {};
  for (const [gid, slots] of Object.entries(raw)) {
    if (Array.isArray(slots) && slots.length > 0) {
      out[gid] = slots.map((s) => ({ start: s.start, end: s.end }));
    }
  }
  return out;
}

/** Get effective slots for a shift. Shift 2 falls back to shift 1 when not configured yet. */
export function getShiftPairSlots(
  shift: number | undefined | null,
  shiftPairSlots?: Partial<ShiftPairSlots> | null,
  legacyPairSlots?: PairSlotConfig[] | null
): PairSlotConfig[] {
  const s = normalizeShift(shift);
  if (s === 2 && Array.isArray(shiftPairSlots?.[2]) && shiftPairSlots[2].length > 0) {
    return shiftPairSlots[2];
  }
  if (Array.isArray(shiftPairSlots?.[1]) && shiftPairSlots[1].length > 0) {
    return shiftPairSlots[1];
  }
  return getNormalizedPairSlots(legacyPairSlots ?? undefined);
}

/**
 * Single source of truth for resolving a group's pair times.
 * Priority: group custom override (`groupPairSlots[group.id]`) -> shift slots (`shiftPairSlots[group.shift]`).
 */
export function getGroupPairSlots(
  group: { id: string; shift?: number } | null | undefined,
  shiftPairSlots?: Partial<ShiftPairSlots> | null,
  groupPairSlots?: Record<string, PairSlotConfig[]> | null,
  legacyPairSlots?: PairSlotConfig[] | null
): PairSlotConfig[] {
  if (group && groupPairSlots && Array.isArray(groupPairSlots[group.id]) && groupPairSlots[group.id].length > 0) {
    return groupPairSlots[group.id];
  }
  return getShiftPairSlots(group?.shift, shiftPairSlots, legacyPairSlots);
}

export function getGroupPairSource(
  group: { id: string; shift?: number },
  shiftPairSlots?: Partial<ShiftPairSlots> | null,
  groupPairSlots?: Record<string, PairSlotConfig[]> | null
): 'group' | 'shift1' | 'shift2' | 'shift2_fallback' {
  if (groupPairSlots && Array.isArray(groupPairSlots[group.id]) && groupPairSlots[group.id].length > 0) {
    return 'group';
  }
  if (normalizeShift(group.shift) === 2) {
    return isShift2Configured(shiftPairSlots) ? 'shift2' : 'shift2_fallback';
  }
  return 'shift1';
}

export function buildGroupPairSlotsMap(
  groups: { id: string; shift?: number }[],
  shiftPairSlots?: Partial<ShiftPairSlots> | null,
  groupPairSlots?: Record<string, PairSlotConfig[]> | null,
  legacyPairSlots?: PairSlotConfig[] | null
): Record<string, PairSlotConfig[]> {
  const map: Record<string, PairSlotConfig[]> = {};
  for (const g of groups) {
    map[g.id] = getGroupPairSlots(g, shiftPairSlots, groupPairSlots, legacyPairSlots);
  }
  return map;
}

export function getMaxPairCountAcrossGroups(
  groups: { id: string; shift?: number }[],
  shiftPairSlots?: Partial<ShiftPairSlots> | null,
  groupPairSlots?: Record<string, PairSlotConfig[]> | null,
  legacyPairSlots?: PairSlotConfig[] | null
): number {
  let max = getShiftPairSlots(1, shiftPairSlots, legacyPairSlots).length;
  if (isShift2Configured(shiftPairSlots)) {
    max = Math.max(max, shiftPairSlots![2]!.length);
  }
  for (const g of groups) {
    max = Math.max(max, getGroupPairSlots(g, shiftPairSlots, groupPairSlots, legacyPairSlots).length);
  }
  return Math.max(1, max);
}

export interface TimeIntervalMinutes {
  start: number;
  end: number;
}

export function getSlotIntervalMinutes(
  slots: PairSlotConfig[] | undefined | null,
  slotIdx: number
): TimeIntervalMinutes | null {
  if (!Array.isArray(slots) || slotIdx < 0 || slotIdx >= slots.length) return null;
  const s = slots[slotIdx];
  const start = parseTimeToMinutes(s.start);
  const end = parseTimeToMinutes(s.end);
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

/** Strict open-interval overlap check: back-to-back lessons (09:20 -> 09:20) do NOT conflict. */
export function timeIntervalsOverlap(a: TimeIntervalMinutes, b: TimeIntervalMinutes): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Derives actual break minutes between consecutive pairs from slot times. */
export function detectBreakMinutes(slots: PairSlotConfig[]): number {
  if (!Array.isArray(slots) || slots.length < 2) return 10;
  const counts = new Map<number, number>();
  let firstValid: number | null = null;
  for (let i = 0; i < slots.length - 1; i++) {
    const endCur = parseTimeToMinutes(slots[i].end);
    const startNext = parseTimeToMinutes(slots[i + 1].start);
    if (endCur === null || startNext === null) continue;
    const diff = startNext - endCur;
    if (diff < 0 || diff > 180) continue;
    if (firstValid === null) firstValid = diff;
    counts.set(diff, (counts.get(diff) || 0) + 1);
  }
  if (firstValid === null) return 10;
  let best = firstValid;
  let bestCount = -1;
  for (const [val, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      best = val;
      bestCount = cnt;
    }
  }
  return best;
}

export function parseTimeToMinutes(value: string): number | null {
  const m = TIME_RE.exec((value || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getPairDurationMinutes(slot: PairSlotConfig): number | null {
  const start = parseTimeToMinutes(slot.start);
  const end = parseTimeToMinutes(slot.end);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

export function getPairSlotsSummary(pairSlots?: PairSlotConfig[]): string {
  const slots = getNormalizedPairSlots(pairSlots);
  const durations = slots.map(getPairDurationMinutes);
  if (durations.every((d): d is number => d !== null && d === durations[0])) {
    return `${durations[0]} daqiqa`;
  }
  return 'maxsus vaqt';
}

export function validatePairSlots(slots: PairSlotConfig[]): string[] {
  const errors: string[] = [];
  if (!Array.isArray(slots) || slots.length === 0) {
    return ['Kamida 1 ta para bo‘lishi kerak.'];
  }

  let prevEnd: number | null = null;
  slots.forEach((slot, idx) => {
    const start = parseTimeToMinutes(slot.start);
    const end = parseTimeToMinutes(slot.end);
    if (start === null || end === null) {
      errors.push(`${idx + 1}-para vaqti noto‘g‘ri formatda (masalan: 08:00 – 09:20).`);
      prevEnd = null;
      return;
    }
    if (end <= start) {
      errors.push(`${idx + 1}-para tugash vaqti boshlanish vaqtidan keyin bo‘lishi kerak.`);
    }
    if (prevEnd !== null && start < prevEnd) {
      errors.push(`${idx + 1}-para boshlanishi ${idx}-para tugash vaqti bilan kesishmoqda.`);
    }
    prevEnd = end;
  });

  return errors;
}

export function generateSequentialPairSlots(params: {
  start: string;
  count: number;
  durationMin: number;
  breakMin: number;
}): PairSlotConfig[] {
  const startMin = parseTimeToMinutes(params.start) ?? 8 * 60;
  const count = Math.max(MIN_PAIRS_PER_DAY, Math.min(MAX_PAIRS_PER_DAY, Math.round(params.count) || DEFAULT_PAIRS_PER_DAY));
  const durationMin = Math.max(15, Math.min(240, Math.round(params.durationMin) || 80));
  const breakMin = Math.max(0, Math.min(120, Math.round(params.breakMin) || 0));

  const out: PairSlotConfig[] = [];
  let cursor = startMin;
  for (let i = 0; i < count; i++) {
    const end = Math.min(23 * 60 + 59, cursor + durationMin);
    out.push({ start: formatMinutesToTime(cursor), end: formatMinutesToTime(end) });
    cursor = Math.min(23 * 60 + 58, end + breakMin);
  }
  return out;
}

export function getNormalizedPairSlots(pairSlots?: PairSlotConfig[]): PairSlotConfig[] {
  if (Array.isArray(pairSlots) && pairSlots.length > 0) return pairSlots;
  return DEFAULT_PARA_SLOTS;
}

export function getSlotLabels(pairSlots?: PairSlotConfig[]): string[] {
  return getNormalizedPairSlots(pairSlots).map(
    (s, idx) => `${idx + 1}-para\n${s.start}-${s.end}`
  );
}

export function getOpenDayIndices(closedDays: number[] = []): number[] {
  const closed = new Set(closedDays);
  return [0, 1, 2, 3, 4, 5].filter((d) => !closed.has(d));
}

export function getMaxWeekSlots(closedDays: number[] = [], pairCount = DEFAULT_PAIRS_PER_DAY): number {
  return getOpenDayIndices(closedDays).length * Math.max(1, pairCount);
}

export function parseDayIndicesFromText(value: string): number[] {
  const lower = value.toLowerCase();
  const out = new Set<number>();
  const aliases: [number, string[]][] = [
    [0, ['dushanba', 'du', 'mon']],
    [1, ['seshanba', 'se', 'tue']],
    [2, ['chorshanba', 'ch', 'wed']],
    [3, ['payshanba', 'pa', 'thu']],
    [4, ['juma', 'ju', 'fri']],
    [5, ['shanba', 'sh', 'sat']],
  ];
  for (const [idx, words] of aliases) {
    for (const w of words) {
      const re = new RegExp(`(^|[^a-zA-Zа-яА-ЯёЁ])${w}([^a-zA-Zа-яА-ЯёЁ]|$)`, 'i');
      if (re.test(lower)) out.add(idx);
    }
  }
  return [...out].sort((a, b) => a - b);
}

export interface BlockedEntitySlot {
  id: string;
  day: number;
  slot: number;
  /** Optional shift restriction: 1 or 2. Omitted/undefined applies to BOTH shifts (legacy default). */
  shift?: ShiftNumber;
}

export interface BlockedTeacherGroupSlot {
  teacherId: string;
  groupId: string;
  day: number;
  slot: number;
}

export function parseStrCsv(value?: string): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseIntCsv(value?: string): number[] {
  if (!value) return [];
  return value
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n));
}

/** Merge visual blockedTeacherDays + blockedTeacherPairs + shift-scoped maps + GLOBAL teacher_unavailable constraints (skips per-group rules). */
export function collectBlockedTeacherSlots(params: {
  blockedTeacherDays?: Record<string, number[]>;
  blockedTeacherPairs?: Record<string, string[]>;
  blockedTeacherShiftDays?: Record<string, number[]>;
  blockedTeacherShiftPairs?: Record<string, string[]>;
  constraints?: Constraint[];
  pairCount?: number;
}): BlockedEntitySlot[] {
  const {
    blockedTeacherDays = {},
    blockedTeacherPairs = {},
    blockedTeacherShiftDays = {},
    blockedTeacherShiftPairs = {},
    constraints = [],
    pairCount = DEFAULT_PAIRS_PER_DAY,
  } = params;

  const seen = new Set<string>();
  const result: BlockedEntitySlot[] = [];

  const push = (id: string, day: number, slot: number, shift?: ShiftNumber) => {
    if (day < 0 || day > 5 || slot < 0 || slot >= pairCount) return;
    const k = `${id}|${shift ?? 0}|${day}|${slot}`;
    if (!seen.has(k)) {
      seen.add(k);
      result.push(shift ? { id, day, slot, shift } : { id, day, slot });
    }
  };

  for (const [teacherId, days] of Object.entries(blockedTeacherDays)) {
    for (const d of days || []) {
      for (let s = 0; s < pairCount; s++) push(teacherId, d, s);
    }
  }

  for (const [teacherId, keys] of Object.entries(blockedTeacherPairs)) {
    for (const key of keys || []) {
      const [dStr, sStr] = key.split('-');
      const d = Number(dStr);
      const s = Number(sStr);
      if (Number.isInteger(d) && Number.isInteger(s)) push(teacherId, d, s);
    }
  }

  for (const [scopedKey, days] of Object.entries(blockedTeacherShiftDays)) {
    const colon = scopedKey.indexOf(':');
    if (colon <= 0) continue;
    const sh = Number(scopedKey.slice(0, colon));
    const teacherId = scopedKey.slice(colon + 1);
    if (sh !== 1 && sh !== 2) continue;
    for (const d of days || []) {
      for (let s = 0; s < pairCount; s++) push(teacherId, d, s, sh);
    }
  }

  for (const [scopedKey, keys] of Object.entries(blockedTeacherShiftPairs)) {
    const colon = scopedKey.indexOf(':');
    if (colon <= 0) continue;
    const sh = Number(scopedKey.slice(0, colon));
    const teacherId = scopedKey.slice(colon + 1);
    if (sh !== 1 && sh !== 2) continue;
    for (const key of keys || []) {
      const [dStr, sStr] = key.split('-');
      const d = Number(dStr);
      const s = Number(sStr);
      if (Number.isInteger(d) && Number.isInteger(s)) push(teacherId, d, s, sh);
    }
  }

  for (const c of constraints) {
    if (!c.isActive || c.type !== 'teacher_unavailable' || !c.params?.teacherId) continue;
    // Skip per-group teacher rules so they NEVER leak into other groups!
    if (parseStrCsv(c.params.groupIds).length > 0) continue;
    const explicitDays = parseIntCsv(c.params.days);
    const days = explicitDays.length > 0 ? explicitDays : parseDayIndicesFromText(c.params.value || '');
    const explicitSlots = parseIntCsv(c.params.slots);
    const slots = explicitSlots.length > 0 ? explicitSlots : Array.from({ length: pairCount }, (_, i) => i);
    const shifts = parseIntCsv(c.params.shifts).filter((sh): sh is ShiftNumber => sh === 1 || sh === 2);
    const targetShifts: (ShiftNumber | undefined)[] =
      shifts.length === 1 ? [shifts[0]] : [undefined];
    for (const sh of targetShifts) {
      for (const d of days) {
        for (const s of slots) push(c.params.teacherId, d, s, sh);
      }
    }
  }

  return result;
}

/** Collect teacher day/para blocks that apply ONLY to specific groups (e.g. Rustamov R closed Mon/Tue for 1-26 only). */
export function collectBlockedTeacherGroupSlots(params: {
  constraints?: Constraint[];
  pairCount?: number;
}): BlockedTeacherGroupSlot[] {
  const { constraints = [], pairCount = DEFAULT_PAIRS_PER_DAY } = params;
  const seen = new Set<string>();
  const result: BlockedTeacherGroupSlot[] = [];

  for (const c of constraints) {
    if (!c.isActive || c.type !== 'teacher_unavailable' || !c.params?.teacherId) continue;
    const groupIds = parseStrCsv(c.params.groupIds);
    if (groupIds.length === 0) continue;
    const explicitDays = parseIntCsv(c.params.days);
    const days = explicitDays.length > 0 ? explicitDays : parseDayIndicesFromText(c.params.value || '');
    const explicitSlots = parseIntCsv(c.params.slots);
    const slots = explicitSlots.length > 0 ? explicitSlots : Array.from({ length: pairCount }, (_, i) => i);
    for (const gid of groupIds) {
      for (const d of days) {
        if (d < 0 || d > 5) continue;
        for (const s of slots) {
          if (s < 0 || s >= pairCount) continue;
          const k = `${c.params.teacherId}|${gid}|${d}|${s}`;
          if (!seen.has(k)) {
            seen.add(k);
            result.push({ teacherId: c.params.teacherId, groupId: gid, day: d, slot: s });
          }
        }
      }
    }
  }

  return result;
}

export function collectBlockedSubjectSlots(params: {
  blockedSubjectDays?: Record<string, number[]>;
  blockedSubjectPairs?: Record<string, string[]>;
  blockedSubjectShiftDays?: Record<string, number[]>;
  blockedSubjectShiftPairs?: Record<string, string[]>;
  pairCount?: number;
}): BlockedEntitySlot[] {
  const {
    blockedSubjectDays = {},
    blockedSubjectPairs = {},
    blockedSubjectShiftDays = {},
    blockedSubjectShiftPairs = {},
    pairCount = DEFAULT_PAIRS_PER_DAY,
  } = params;

  const seen = new Set<string>();
  const result: BlockedEntitySlot[] = [];

  const push = (id: string, day: number, slot: number, shift?: ShiftNumber) => {
    if (day < 0 || day > 5 || slot < 0 || slot >= pairCount) return;
    const k = `${id}|${shift ?? 0}|${day}|${slot}`;
    if (!seen.has(k)) {
      seen.add(k);
      result.push(shift ? { id, day, slot, shift } : { id, day, slot });
    }
  };

  for (const [subjectId, days] of Object.entries(blockedSubjectDays)) {
    for (const d of days || []) {
      for (let s = 0; s < pairCount; s++) push(subjectId, d, s);
    }
  }

  for (const [subjectId, keys] of Object.entries(blockedSubjectPairs)) {
    for (const key of keys || []) {
      const [dStr, sStr] = key.split('-');
      const d = Number(dStr);
      const s = Number(sStr);
      if (Number.isInteger(d) && Number.isInteger(s)) push(subjectId, d, s);
    }
  }

  for (const [scopedKey, days] of Object.entries(blockedSubjectShiftDays)) {
    const colon = scopedKey.indexOf(':');
    if (colon <= 0) continue;
    const sh = Number(scopedKey.slice(0, colon));
    const subjectId = scopedKey.slice(colon + 1);
    if (sh !== 1 && sh !== 2) continue;
    for (const d of days || []) {
      for (let s = 0; s < pairCount; s++) push(subjectId, d, s, sh);
    }
  }

  for (const [scopedKey, keys] of Object.entries(blockedSubjectShiftPairs)) {
    const colon = scopedKey.indexOf(':');
    if (colon <= 0) continue;
    const sh = Number(scopedKey.slice(0, colon));
    const subjectId = scopedKey.slice(colon + 1);
    if (sh !== 1 && sh !== 2) continue;
    for (const key of keys || []) {
      const [dStr, sStr] = key.split('-');
      const d = Number(dStr);
      const s = Number(sStr);
      if (Number.isInteger(d) && Number.isInteger(s)) push(subjectId, d, s, sh);
    }
  }

  return result;
}

export function collectBlockedGroupSlots(params: {
  blockedGroupDays?: Record<string, number[]>;
  blockedGroupPairs?: Record<string, string[]>;
  pairCount?: number;
}): BlockedEntitySlot[] {
  // Kun/para yopish mantiqi fanlarniki bilan bir xil
  return collectBlockedSubjectSlots({
    blockedSubjectDays: params.blockedGroupDays,
    blockedSubjectPairs: params.blockedGroupPairs,
    pairCount: params.pairCount,
  });
}

export function countOpenSlotsForEntity(params: {
  entityId: string;
  blockedDays?: Record<string, number[]>;
  blockedPairs?: Record<string, string[]>;
  closedDays?: number[];
  pairCount?: number;
}): number {
  const {
    entityId,
    blockedDays = {},
    blockedPairs = {},
    closedDays = [],
    pairCount = DEFAULT_PAIRS_PER_DAY,
  } = params;
  const closed = new Set(closedDays);
  const fullBlocked = new Set(blockedDays[entityId] || []);
  const pairBlocked = new Set(blockedPairs[entityId] || []);

  let open = 0;
  for (let d = 0; d < 6; d++) {
    if (closed.has(d) || fullBlocked.has(d)) continue;
    for (let s = 0; s < pairCount; s++) {
      if (!pairBlocked.has(`${d}-${s}`)) open++;
    }
  }
  return open;
}

import type { Constraint, PairSlotConfig } from '../stores/useDataStore';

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

export const DEFAULT_PAIRS_PER_DAY = DEFAULT_PARA_SLOTS.length; // 4

export const MIN_PAIRS_PER_DAY = 1;
export const MAX_PAIRS_PER_DAY = 8;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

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

/** Merge visual blockedTeacherDays + blockedTeacherPairs + GLOBAL teacher_unavailable constraints (skips per-group rules). */
export function collectBlockedTeacherSlots(params: {
  blockedTeacherDays?: Record<string, number[]>;
  blockedTeacherPairs?: Record<string, string[]>;
  constraints?: Constraint[];
  pairCount?: number;
}): BlockedEntitySlot[] {
  const {
    blockedTeacherDays = {},
    blockedTeacherPairs = {},
    constraints = [],
    pairCount = DEFAULT_PAIRS_PER_DAY,
  } = params;

  const seen = new Set<string>();
  const result: BlockedEntitySlot[] = [];

  const push = (id: string, day: number, slot: number) => {
    if (day < 0 || day > 5 || slot < 0 || slot >= pairCount) return;
    const k = `${id}|${day}|${slot}`;
    if (!seen.has(k)) {
      seen.add(k);
      result.push({ id, day, slot });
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

  for (const c of constraints) {
    if (!c.isActive || c.type !== 'teacher_unavailable' || !c.params?.teacherId) continue;
    // Skip per-group teacher rules so they NEVER leak into other groups!
    if (parseStrCsv(c.params.groupIds).length > 0) continue;
    const explicitDays = parseIntCsv(c.params.days);
    const days = explicitDays.length > 0 ? explicitDays : parseDayIndicesFromText(c.params.value || '');
    const explicitSlots = parseIntCsv(c.params.slots);
    const slots = explicitSlots.length > 0 ? explicitSlots : Array.from({ length: pairCount }, (_, i) => i);
    for (const d of days) {
      for (const s of slots) push(c.params.teacherId, d, s);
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
  pairCount?: number;
}): BlockedEntitySlot[] {
  const {
    blockedSubjectDays = {},
    blockedSubjectPairs = {},
    pairCount = DEFAULT_PAIRS_PER_DAY,
  } = params;

  const seen = new Set<string>();
  const result: BlockedEntitySlot[] = [];

  const push = (id: string, day: number, slot: number) => {
    if (day < 0 || day > 5 || slot < 0 || slot >= pairCount) return;
    const k = `${id}|${day}|${slot}`;
    if (!seen.has(k)) {
      seen.add(k);
      result.push({ id, day, slot });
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

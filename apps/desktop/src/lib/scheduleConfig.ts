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

/** Merge visual blockedTeacherDays + blockedTeacherPairs + legacy text teacher_unavailable constraints. */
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
    const days = parseDayIndicesFromText(c.params.value || '');
    for (const d of days) {
      for (let s = 0; s < pairCount; s++) push(c.params.teacherId, d, s);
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

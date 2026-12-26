import type {
  Constraint,
  Group,
  Lesson,
  PairSlotConfig,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../stores/useDataStore';
import type {
  ConflictAnalysis,
  CriticalConflictItem,
  ScheduleRuleOptions,
  SoftConflictItem,
} from './conflictResolver';
import {
  DEFAULT_PAIRS_PER_DAY,
  SCHEDULE_DAY_LABELS,
  getGroupPairSlots,
  getSlotIntervalMinutes,
  timeIntervalsOverlap,
  type TimeIntervalMinutes,
} from './scheduleConfig';

export interface EntryMove {
  entryId: string;
  lessonId: string;
  fromDay: number;
  fromSlot: number;
  toDay: number;
  toSlot: number;
}

export type FixStrategy = 'move' | 'swap' | 'chain' | 'repair';

export interface FixOption {
  moves: EntryMove[];
  entries: TimetableEntry[];
  hard: number;
  soft: number;
  score: number;
  strategy: FixStrategy;
  strategyLabel: string;
}

export interface DiagnosisAction {
  label: string;
  route: string;
}

export interface ConflictDiagnosis {
  summary: string;
  details: string[];
  hints: string[];
  actions: DiagnosisAction[];
}

export interface FixSuggestions {
  options: FixOption[];
  /** Yechim topilmasa: nechta variant qaysi sababga ko'ra yaroqsiz bo'ldi */
  blocked: { teacher: number; group: number; closed: number };
  diagnosis: ConflictDiagnosis | null;
}

export interface SmartSolveParams {
  timetable: TimetableEntry[];
  lessons: Lesson[];
  teachers: Teacher[];
  groups: Group[];
  rooms: Room[];
  subjects: Subject[];
  constraints?: Constraint[];
  options?: ScheduleRuleOptions;
  analyze: (t: TimetableEntry[]) => ConflictAnalysis;
}

export const softTotalOf = (a: ConflictAnalysis) =>
  a.teacherGapCount + a.groupGapCount + a.sameDayDuplicateCount;

export function diffMoves(before: TimetableEntry[], after: TimetableEntry[]): EntryMove[] {
  const old = new Map(before.map((e) => [e.id, e]));
  return after.flatMap((e) => {
    const o = old.get(e.id);
    if (!o || (o.day === e.day && o.slot === e.slot)) return [];
    return [
      {
        entryId: e.id,
        lessonId: e.lessonId,
        fromDay: o.day,
        fromSlot: o.slot,
        toDay: e.day,
        toSlot: e.slot,
      },
    ];
  });
}

const DAY_COUNT = SCHEDULE_DAY_LABELS.length; // 6
const STRATEGY_LABELS: Record<FixStrategy, string> = {
  move: "Bo'sh katakka ko'chirish",
  swap: "O'rin almashtirish",
  chain: "Zanjirli ko'chirish",
  repair: 'Aqlli qayta joylashtirish',
};

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function splitTeacherPersons(raw: string): { key: string; display: string }[] {
  const out: { key: string; display: string }[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.replace(/\s+/g, ' ').toLowerCase();
    if (key === 'vakant' || !key) continue;
    if (!out.some((x) => x.key === key)) out.push({ key, display: trimmed });
  }
  return out;
}

function getAllowedConsecutiveIds(constraints: Constraint[] = []): Set<string> {
  const allowed = new Set<string>();
  for (const c of constraints) {
    if (c.isActive && c.type === 'consecutive_lessons' && c.params?.subjectId) {
      allowed.add(c.params.subjectId);
    }
  }
  return allowed;
}

interface MoveUnit {
  idx: number;
  entryIndices: number[];
  entryIds: string[];
  lessonId: string;
  lesson: Lesson;
  groupId: string;
  subjectId: string;
  shift: 1 | 2;
  pairCount: number;
  personKeys: string[];
  teacherIds: string[];
  origDay: number;
  origSlot: number;
  day: number;
  slot: number;
  /** blocked[day * maxPairCount + slot] === 1 when forbidden by closed/blocked rules */
  blocked: Uint8Array;
  /** Neighbors sharing group OR at least one teacher person (excluding self) */
  groupNeighbors: number[];
  teacherNeighbors: number[];
  allNeighbors: number[];
  /** Indices of ALL units sharing group OR person — used for fast soft scoring */
  sameGroupSet: Set<number>;
}

interface FastContext {
  baseEntries: TimetableEntry[];
  units: MoveUnit[];
  entryIdToUnit: Map<string, number>;
  groupSlotsMap: Map<string, PairSlotConfig[] | null>;
  groupIntervalsMap: Map<string, (TimeIntervalMinutes | null)[]>;
  groupMap: Map<string, Group>;
  teacherNameMap: Map<string, string>;
  subjectNameMap: Map<string, string>;
  personDisplayMap: Map<string, string>;
  closedDaySet: Set<number>;
  maxPairCount: number;
  preferEarlyDays: boolean;
  allowedConsecutive: Set<string>;
  /** Precomputed overlap lookup: key `${groupA}|${slotA}|${groupB}|${slotB}` */
  overlapCache: Map<string, boolean>;
  /** For blocked stats when diagnosing single conflicts */
  blockedTeacherSet: Set<string>;
  blockedTeacherGroupSet: Set<string>;
  blockedSubjectSet: Set<string>;
  blockedGroupSet: Set<string>;
  hasTimeConfig: boolean;
}

function buildFastContext(params: {
  timetable: TimetableEntry[];
  lessons: Lesson[];
  teachers: Teacher[];
  groups: Group[];
  subjects: Subject[];
  constraints?: Constraint[];
  options?: ScheduleRuleOptions;
}): FastContext {
  const {
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints = [],
    options = {},
  } = params;

  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const teacherNameMap = new Map(teachers.map((t) => [t.id, t.name]));
  const subjectNameMap = new Map(subjects.map((s) => [s.id, s.name]));
  const vacantIds = new Set(
    teachers.filter((t) => t.name.trim().toLowerCase() === 'vakant').map((t) => t.id)
  );
  const closedDaySet = new Set(options.closedDays || []);
  const blockedTeacherSet = new Set(
    (options.blockedTeacherSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map(
      (b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`
    )
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );

  const hasTimeConfig = Boolean(
    options.groupPairSlotsMap ||
      options.shiftPairSlots ||
      options.groupPairSlots ||
      options.legacyPairSlots
  );

  const groupSlotsMap = new Map<string, PairSlotConfig[] | null>();
  const groupIntervalsMap = new Map<string, (TimeIntervalMinutes | null)[]>();

  const resolveSlots = (gid: string): PairSlotConfig[] | null => {
    if (groupSlotsMap.has(gid)) return groupSlotsMap.get(gid) ?? null;
    if (!hasTimeConfig) {
      groupSlotsMap.set(gid, null);
      groupIntervalsMap.set(gid, []);
      return null;
    }
    let slots: PairSlotConfig[] | null = null;
    if (
      options.groupPairSlotsMap &&
      Array.isArray(options.groupPairSlotsMap[gid]) &&
      options.groupPairSlotsMap[gid].length > 0
    ) {
      slots = options.groupPairSlotsMap[gid];
    } else {
      const g = groupMap.get(gid);
      slots = getGroupPairSlots(
        g || { id: gid, shift: 1 },
        options.shiftPairSlots,
        options.groupPairSlots,
        options.legacyPairSlots
      );
    }
    groupSlotsMap.set(gid, slots);
    groupIntervalsMap.set(
      gid,
      slots ? slots.map((_, sIdx) => getSlotIntervalMinutes(slots, sIdx)) : []
    );
    return slots;
  };

  let maxPairCount = Math.max(1, options.pairCount || DEFAULT_PAIRS_PER_DAY);
  for (const g of groups) {
    const sl = resolveSlots(g.id);
    if (sl && sl.length > maxPairCount) maxPairCount = sl.length;
  }

  // Group entries sharing (lessonId, day, slot) into atomic units
  const unitMap = new Map<string, number>();
  const units: MoveUnit[] = [];
  const entryIdToUnit = new Map<string, number>();
  const personDisplayMap = new Map<string, string>();

  for (let i = 0; i < timetable.length; i++) {
    const e = timetable[i];
    const lesson = lessonMap.get(e.lessonId);
    if (!lesson) continue;
    const key = `${e.lessonId}|${e.day}|${e.slot}`;
    const existingIdx = unitMap.get(key);
    if (existingIdx !== undefined) {
      units[existingIdx].entryIndices.push(i);
      units[existingIdx].entryIds.push(e.id);
      entryIdToUnit.set(e.id, existingIdx);
      continue;
    }

    const slots = resolveSlots(lesson.groupId);
    const pairCount =
      slots && slots.length > 0 ? slots.length : Math.max(1, options.pairCount || DEFAULT_PAIRS_PER_DAY);
    if (pairCount > maxPairCount) maxPairCount = pairCount;
    const shift: 1 | 2 = groupMap.get(lesson.groupId)?.shift === 2 ? 2 : 1;

    const personKeys: string[] = [];
    const seenPerson = new Set<string>();
    for (const tid of lesson.teacherIds) {
      if (vacantIds.has(tid)) continue;
      const tName = teacherNameMap.get(tid) || '';
      const parts = splitTeacherPersons(tName);
      if (parts.length === 0) {
        if (tName.trim().toLowerCase() === 'vakant') continue;
        const pk = `id:${tid}`;
        if (!seenPerson.has(pk)) {
          seenPerson.add(pk);
          personKeys.push(pk);
          if (!personDisplayMap.has(pk)) personDisplayMap.set(pk, tName || "O'qituvchi");
        }
      } else {
        for (const p of parts) {
          if (!seenPerson.has(p.key)) {
            seenPerson.add(p.key);
            personKeys.push(p.key);
            if (!personDisplayMap.has(p.key)) personDisplayMap.set(p.key, p.display);
          }
        }
      }
    }

    const idx = units.length;
    unitMap.set(key, idx);
    entryIdToUnit.set(e.id, idx);
    units.push({
      idx,
      entryIndices: [i],
      entryIds: [e.id],
      lessonId: e.lessonId,
      lesson,
      groupId: lesson.groupId,
      subjectId: lesson.subjectId,
      shift,
      pairCount,
      personKeys,
      teacherIds: lesson.teacherIds.filter((tid) => !vacantIds.has(tid)),
      origDay: e.day,
      origSlot: e.slot,
      day: e.day,
      slot: e.slot,
      blocked: new Uint8Array(DAY_COUNT * maxPairCount),
      groupNeighbors: [],
      teacherNeighbors: [],
      allNeighbors: [],
      sameGroupSet: new Set<number>(),
    });
  }

  // Reallocate blocked arrays if maxPairCount grew during lesson scan, then populate
  for (const u of units) {
    if (u.blocked.length !== DAY_COUNT * maxPairCount) {
      u.blocked = new Uint8Array(DAY_COUNT * maxPairCount);
    }
    for (let d = 0; d < DAY_COUNT; d++) {
      for (let s = 0; s < maxPairCount; s++) {
        let isBlocked = false;
        if (closedDaySet.has(d) || s >= u.pairCount) {
          isBlocked = true;
        } else if (blockedGroupSet.has(`${u.groupId}|${d}|${s}`)) {
          isBlocked = true;
        } else if (
          blockedSubjectSet.has(`${u.subjectId}|${d}|${s}`) ||
          blockedSubjectSet.has(`${u.subjectId}|s${u.shift}|${d}|${s}`)
        ) {
          isBlocked = true;
        } else {
          for (const tid of u.lesson.teacherIds) {
            if (
              blockedTeacherSet.has(`${tid}|${d}|${s}`) ||
              blockedTeacherSet.has(`${tid}|s${u.shift}|${d}|${s}`) ||
              blockedTeacherGroupSet.has(`${tid}|${u.groupId}|${d}|${s}`)
            ) {
              isBlocked = true;
              break;
            }
          }
        }
        if (isBlocked) u.blocked[d * maxPairCount + s] = 1;
      }
    }
  }

  // Precompute neighbor adjacency lists
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    const seenAll = new Set<number>();
    for (let j = 0; j < units.length; j++) {
      if (i === j) continue;
      const b = units[j];
      const sameGroup = a.groupId === b.groupId;
      if (sameGroup) {
        a.sameGroupSet.add(j);
        const canShare =
          a.lesson.teachingMode === 'SplitTeaching' &&
          b.lesson.teachingMode === 'SplitTeaching' &&
          a.subjectId === b.subjectId;
        if (!canShare) {
          a.groupNeighbors.push(j);
          seenAll.add(j);
        }
      }
      const sameSplitLesson =
        a.lessonId === b.lessonId && a.lesson.teachingMode === 'SplitTeaching';
      if (!sameSplitLesson && a.personKeys.length > 0 && b.personKeys.length > 0) {
        let shares = false;
        for (const pk of a.personKeys) {
          if (b.personKeys.includes(pk)) {
            shares = true;
            break;
          }
        }
        if (shares) {
          a.teacherNeighbors.push(j);
          seenAll.add(j);
        }
      }
    }
    a.allNeighbors = Array.from(seenAll);
  }

  return {
    baseEntries: timetable,
    units,
    entryIdToUnit,
    groupSlotsMap,
    groupIntervalsMap,
    groupMap,
    teacherNameMap,
    subjectNameMap,
    personDisplayMap,
    closedDaySet,
    maxPairCount,
    preferEarlyDays: options.preferEarlyDays !== false,
    allowedConsecutive: getAllowedConsecutiveIds(constraints),
    overlapCache: new Map<string, boolean>(),
    blockedTeacherSet,
    blockedTeacherGroupSet,
    blockedSubjectSet,
    blockedGroupSet,
    hasTimeConfig,
  };
}

function isUnitBlocked(ctx: FastContext, u: MoveUnit, day: number, slot: number): boolean {
  if (day < 0 || day >= DAY_COUNT || slot < 0 || slot >= u.pairCount) return true;
  return u.blocked[day * ctx.maxPairCount + slot] === 1;
}

function doGroupSlotsOverlap(
  ctx: FastContext,
  groupA: string,
  slotA: number,
  groupB: string,
  slotB: number
): boolean {
  if (!ctx.hasTimeConfig) return slotA === slotB;
  if (groupA === groupB) return slotA === slotB;
  const key = `${groupA}|${slotA}|${groupB}|${slotB}`;
  const cached = ctx.overlapCache.get(key);
  if (cached !== undefined) return cached;
  const ivA = ctx.groupIntervalsMap.get(groupA)?.[slotA] ?? null;
  const ivB = ctx.groupIntervalsMap.get(groupB)?.[slotB] ?? null;
  const res = ivA && ivB ? timeIntervalsOverlap(ivA, ivB) : slotA === slotB;
  ctx.overlapCache.set(key, res);
  return res;
}

function unitsConflictAt(
  ctx: FastContext,
  a: MoveUnit,
  dayA: number,
  slotA: number,
  b: MoveUnit,
  dayB: number,
  slotB: number
): 'none' | 'group' | 'teacher' {
  if (dayA !== dayB) return 'none';
  if (a.groupId === b.groupId && slotA === slotB) {
    const canShare =
      a.lesson.teachingMode === 'SplitTeaching' &&
      b.lesson.teachingMode === 'SplitTeaching' &&
      a.subjectId === b.subjectId;
    if (!canShare) return 'group';
  }
  const sameSplitLesson =
    a.lessonId === b.lessonId && a.lesson.teachingMode === 'SplitTeaching';
  if (!sameSplitLesson && a.personKeys.length > 0 && b.personKeys.length > 0) {
    if (doGroupSlotsOverlap(ctx, a.groupId, slotA, b.groupId, slotB)) {
      for (const pk of a.personKeys) {
        if (b.personKeys.includes(pk)) return 'teacher';
      }
    }
  }
  return 'none';
}

function getBlockersAt(
  ctx: FastContext,
  u: MoveUnit,
  day: number,
  slot: number,
  excludeSet?: Set<number>
): number[] {
  const blockers: number[] = [];
  for (const nbIdx of u.allNeighbors) {
    if (excludeSet && excludeSet.has(nbIdx)) continue;
    const nb = ctx.units[nbIdx];
    if (nb.day !== day) continue;
    if (unitsConflictAt(ctx, u, day, slot, nb, nb.day, nb.slot) !== 'none') {
      blockers.push(nbIdx);
    }
  }
  return blockers;
}

function countAllHardFast(ctx: FastContext): number {
  let count = 0;
  for (const u of ctx.units) {
    if (isUnitBlocked(ctx, u, u.day, u.slot)) count++;
    for (const nbIdx of u.allNeighbors) {
      if (nbIdx <= u.idx) continue;
      const nb = ctx.units[nbIdx];
      if (nb.day !== u.day) continue;
      if (unitsConflictAt(ctx, u, u.day, u.slot, nb, nb.day, nb.slot) !== 'none') {
        count++;
      }
    }
  }
  return count;
}

function getConflictingUnitIndices(ctx: FastContext): number[] {
  const bad = new Set<number>();
  for (const u of ctx.units) {
    if (isUnitBlocked(ctx, u, u.day, u.slot)) bad.add(u.idx);
    for (const nbIdx of u.allNeighbors) {
      if (nbIdx <= u.idx) continue;
      const nb = ctx.units[nbIdx];
      if (nb.day !== u.day) continue;
      if (unitsConflictAt(ctx, u, u.day, u.slot, nb, nb.day, nb.slot) !== 'none') {
        bad.add(u.idx);
        bad.add(nbIdx);
      }
    }
  }
  return Array.from(bad);
}

function unitHasConflictNow(ctx: FastContext, u: MoveUnit): boolean {
  if (isUnitBlocked(ctx, u, u.day, u.slot)) return true;
  for (const nbIdx of u.allNeighbors) {
    const nb = ctx.units[nbIdx];
    if (nb.day === u.day && unitsConflictAt(ctx, u, u.day, u.slot, nb, nb.day, nb.slot) !== 'none') {
      return true;
    }
  }
  return false;
}

function countUnitConflictsAt(ctx: FastContext, u: MoveUnit, day: number, slot: number): number {
  if (isUnitBlocked(ctx, u, day, slot)) return 1000;
  let c = 0;
  for (const nbIdx of u.allNeighbors) {
    const nb = ctx.units[nbIdx];
    if (nb.day === day && unitsConflictAt(ctx, u, day, slot, nb, nb.day, nb.slot) !== 'none') {
      c++;
    }
  }
  return c;
}

function computeSoftScoreUnit(ctx: FastContext, u: MoveUnit, day: number, slot: number): number {
  // Fast local soft penalty: morning/internal group gaps, same-day duplicate subject, teacher gap, 4th para preference
  let penalty = 0;
  const gSlots: number[] = [slot];
  let sameDaySubj = 0;
  let dayCount = 0;
  for (const nbIdx of u.sameGroupSet) {
    const nb = ctx.units[nbIdx];
    if (nb.day !== day) continue;
    gSlots.push(nb.slot);
    dayCount++;
    if (nb.subjectId === u.subjectId) sameDaySubj++;
  }
  if (sameDaySubj > 0 && !ctx.allowedConsecutive.has(u.subjectId)) {
    penalty += sameDaySubj * 6;
  }
  // Morning / internal gaps
  const maxSlot = Math.max(...gSlots);
  const gSet = new Set(gSlots);
  for (let s = 0; s < maxSlot; s++) {
    if (!gSet.has(s)) penalty += 4;
  }
  // Prefer 1-3 para when day already has < 3 lessons
  if (slot >= 3 && dayCount < 3) penalty += 3;
  // Teacher gap approximation
  if (u.teacherNeighbors.length > 0) {
    const tIvs: { slot: number; iv: TimeIntervalMinutes | null }[] = [
      { slot, iv: ctx.groupIntervalsMap.get(u.groupId)?.[slot] ?? null },
    ];
    for (const nbIdx of u.teacherNeighbors) {
      const nb = ctx.units[nbIdx];
      if (nb.day !== day) continue;
      tIvs.push({ slot: nb.slot, iv: ctx.groupIntervalsMap.get(nb.groupId)?.[nb.slot] ?? null });
    }
    if (tIvs.length >= 2) {
      if (tIvs.every((x) => x.iv !== null)) {
        tIvs.sort((a, b) => a.iv!.start - b.iv!.start);
        let maxEnd = tIvs[0].iv!.end;
        for (let k = 1; k < tIvs.length; k++) {
          if (tIvs[k].iv!.start - maxEnd > 30) penalty += 2;
          if (tIvs[k].iv!.end > maxEnd) maxEnd = tIvs[k].iv!.end;
        }
      } else {
        const sortedSlots = tIvs.map((x) => x.slot).sort((a, b) => a - b);
        const min = sortedSlots[0];
        const max = sortedSlots[sortedSlots.length - 1];
        const uniq = new Set(sortedSlots).size;
        penalty += Math.max(0, max - min + 1 - uniq) * 2;
      }
    }
  }
  if (ctx.preferEarlyDays) penalty += day * 0.05;
  penalty += slot * 0.04;
  return penalty;
}

function materializeEntries(ctx: FastContext): TimetableEntry[] {
  const next = ctx.baseEntries.map((e) => ({ ...e }));
  for (const u of ctx.units) {
    if (u.day === u.origDay && u.slot === u.origSlot) continue;
    for (const eIdx of u.entryIndices) {
      next[eIdx].day = u.day;
      next[eIdx].slot = u.slot;
    }
  }
  return next;
}

function saveUnitPositions(ctx: FastContext): Int16Array {
  const snap = new Int16Array(ctx.units.length * 2);
  for (let i = 0; i < ctx.units.length; i++) {
    snap[i * 2] = ctx.units[i].day;
    snap[i * 2 + 1] = ctx.units[i].slot;
  }
  return snap;
}

function restoreUnitPositions(ctx: FastContext, snap: Int16Array): void {
  for (let i = 0; i < ctx.units.length; i++) {
    ctx.units[i].day = snap[i * 2];
    ctx.units[i].slot = snap[i * 2 + 1];
  }
}

function resetUnitsToOrigin(ctx: FastContext): void {
  for (const u of ctx.units) {
    u.day = u.origDay;
    u.slot = u.origSlot;
  }
}

function countMovedUnits(ctx: FastContext): number {
  let n = 0;
  for (const u of ctx.units) {
    if (u.day !== u.origDay || u.slot !== u.origSlot) n++;
  }
  return n;
}

/**
 * Greedily reverts any unnecessary unit moves while preserving target hard count (and zero regressions).
 * Turns a noisy multi-move repair into a razor-sharp minimal fix.
 */
function pruneUnnecessaryMoves(ctx: FastContext, targetHard: number): void {
  let changed = true;
  let guard = 0;
  while (changed && guard < 4) {
    changed = false;
    guard++;
    for (const u of ctx.units) {
      if (u.day === u.origDay && u.slot === u.origSlot) continue;
      const curDay = u.day;
      const curSlot = u.slot;
      u.day = u.origDay;
      u.slot = u.origSlot;
      if (countAllHardFast(ctx) <= targetHard) {
        changed = true;
      } else {
        u.day = curDay;
        u.slot = curSlot;
      }
    }
  }
}

function getConflictUnitIndicesForItem(ctx: FastContext, conflict: CriticalConflictItem): number[] {
  const seen = new Set<number>();
  for (const id of conflict.entryIds) {
    const idx = ctx.entryIdToUnit.get(id);
    if (idx !== undefined) seen.add(idx);
  }
  return Array.from(seen);
}

/**
 * Fast exact/greedy check for whether a single teacher or group is mathematically overbooked
 * given closed days, blocked slots, and real clock-interval overlaps across shifts.
 */
function estimateMaxNonOverlappingSlots(
  intervals: { day: number; start: number; end: number; fallbackSlot: number }[],
  hasTimes: boolean
): number {
  if (!hasTimes) {
    const uniq = new Set(intervals.map((x) => `${x.day}-${x.fallbackSlot}`));
    return uniq.size;
  }
  // Activity-selection greedy per day computes exact maximum independent set on interval graphs!
  let total = 0;
  for (let d = 0; d < DAY_COUNT; d++) {
    const dayIvs = intervals.filter((x) => x.day === d);
    if (dayIvs.length === 0) continue;
    dayIvs.sort((a, b) => a.end - b.end || a.start - b.start);
    let lastEnd = -1;
    for (const iv of dayIvs) {
      if (iv.start >= lastEnd) {
        total++;
        lastEnd = iv.end;
      }
    }
  }
  return total;
}

export function diagnoseConflict(
  ctx: FastContext,
  conflict: CriticalConflictItem
): ConflictDiagnosis {
  const unitIdxs = getConflictUnitIndicesForItem(ctx, conflict);
  const details: string[] = [];
  const hints: string[] = [];
  const actions: DiagnosisAction[] = [];
  const seenActionRoutes = new Set<string>();
  const addAction = (label: string, route: string) => {
    if (!seenActionRoutes.has(route)) {
      seenActionRoutes.add(route);
      actions.push({ label, route });
    }
  };

  let impossibleFound = false;

  // Check involved teachers across ALL their assigned units & shifts
  const involvedPersons = new Set<string>();
  const involvedGroups = new Set<string>();
  for (const idx of unitIdxs) {
    const u = ctx.units[idx];
    for (const pk of u.personKeys) involvedPersons.add(pk);
    involvedGroups.add(u.groupId);
  }

  for (const pk of involvedPersons) {
    const display = ctx.personDisplayMap.get(pk) || pk;
    const teacherUnits = ctx.units.filter((u) => u.personKeys.includes(pk));
    const totalNeeded = teacherUnits.length;

    // Distinct non-blocked (day, slot) clock intervals where this teacher can actually teach
    const openIvs: { day: number; start: number; end: number; fallbackSlot: number }[] = [];
    const seenKey = new Set<string>();
    const shiftsUsed = new Set<number>();
    let blockedSlotsCount = 0;

    for (const u of teacherUnits) {
      shiftsUsed.add(u.shift);
    }

    // Union of unblocked intervals across the groups/shifts this teacher teaches in
    const repByGroup = new Map<string, MoveUnit>();
    for (const u of teacherUnits) {
      if (!repByGroup.has(u.groupId)) repByGroup.set(u.groupId, u);
    }
    for (const u of repByGroup.values()) {
      for (let d = 0; d < DAY_COUNT; d++) {
        if (ctx.closedDaySet.has(d)) continue;
        for (let s = 0; s < u.pairCount; s++) {
          const isGroupBlk = ctx.blockedGroupSet.has(`${u.groupId}|${d}|${s}`);
          const isTeacherBlk = u.lesson.teacherIds.some(
            (tid) =>
              ctx.blockedTeacherSet.has(`${tid}|${d}|${s}`) ||
              ctx.blockedTeacherSet.has(`${tid}|s${u.shift}|${d}|${s}`) ||
              ctx.blockedTeacherGroupSet.has(`${tid}|${u.groupId}|${d}|${s}`)
          );
          if (isGroupBlk || isTeacherBlk) {
            blockedSlotsCount++;
            continue;
          }
          const iv = ctx.groupIntervalsMap.get(u.groupId)?.[s] ?? null;
          const k = iv ? `${d}|${iv.start}-${iv.end}` : `${d}|slot${s}`;
          if (!seenKey.has(k)) {
            seenKey.add(k);
            openIvs.push({
              day: d,
              start: iv ? iv.start : s * 100,
              end: iv ? iv.end : s * 100 + 80,
              fallbackSlot: s,
            });
          }
        }
      }
    }

    const maxCapacity = estimateMaxNonOverlappingSlots(openIvs, ctx.hasTimeConfig);
    if (totalNeeded > maxCapacity) {
      impossibleFound = true;
      details.push(
        `${display}: jami ${totalNeeded} para dars bor, lekin ochiq (bir-biri bilan kesishmaydigan) vaqtlar atigi ${maxCapacity} ta!`
      );
      if (blockedSlotsCount > 0) {
        hints.push(`${display} uchun yopilgan kun/paralardan kamida ${totalNeeded - maxCapacity} tasini oching.`);
        addAction("O'qituvchi qoidalari", '/constraints/teacher');
      }
      if (shiftsUsed.size > 1) {
        hints.push(
          `1-smena va 2-smena dars vaqtlari soat jihatdan kesishmoqda — soatlar siljitilsa ${display} uchun qo'shimcha bo'sh para ochiladi.`
        );
        addAction('Dars vaqtlarini sozlash', '/settings');
      }
      hints.push(`Yoki ${display} dars yuklamasini tekshirib, boshqa o'qituvchiga taqsimlang.`);
      addAction('Dars yuklamasi', '/lessons/workload');
    } else if (shiftsUsed.size > 1 && maxCapacity - totalNeeded <= 2) {
      details.push(
        `${display} ikkala smenada dars beradi: ${totalNeeded} para dars / ${maxCapacity} ta kesishmaydigan ochiq vaqt (deyarli to'la).`
      );
      hints.push(
        "1-smena va 2-smena dars vaqtlari kesishishini kamaytirish yoki yopiq kun/paralarni ochish yechimni osonlashtiradi."
      );
      addAction('Dars vaqtlarini sozlash', '/settings');
      addAction("O'qituvchi qoidalari", '/constraints/teacher');
    } else if (totalNeeded >= maxCapacity - 1 && maxCapacity > 0) {
      details.push(
        `${display} juda zich yuklangan: ${totalNeeded} para dars / ${maxCapacity} ta ochiq vaqt.`
      );
      addAction("O'qituvchi qoidalari", '/constraints/teacher');
    }
  }

  for (const gid of involvedGroups) {
    const gName = ctx.groupMap.get(gid)?.name || 'Guruh';
    const gUnits = ctx.units.filter((u) => u.groupId === gid);
    // Count distinct (day, slot) pairs occupied if all split pairs shared properly
    const sample = gUnits[0];
    if (!sample) continue;
    let openSlots = 0;
    for (let d = 0; d < DAY_COUNT; d++) {
      if (ctx.closedDaySet.has(d)) continue;
      for (let s = 0; s < sample.pairCount; s++) {
        if (!ctx.blockedGroupSet.has(`${gid}|${d}|${s}`)) openSlots++;
      }
    }
    if (gUnits.length > openSlots) {
      impossibleFound = true;
      details.push(
        `${gName}: ${gUnits.length} ta dars bor, lekin guruh uchun atigi ${openSlots} ta ochiq para mavjud!`
      );
      hints.push(`${gName} uchun yopilgan kun/paralarni oching yoki kunlik para sonini oshiring.`);
      addAction('Guruh qoidalari', '/constraints/group');
      addAction('Dars vaqtlarini sozlash', '/settings');
    }
  }

  // Detect explicit clock-time overlap between conflicting entries from different groups/shifts
  if (unitIdxs.length >= 2) {
    const first = ctx.units[unitIdxs[0]];
    const second = ctx.units[unitIdxs[1]];
    if (first && second && first.groupId !== second.groupId && first.shift !== second.shift) {
      const ivA = ctx.groupIntervalsMap.get(first.groupId)?.[first.slot];
      const ivB = ctx.groupIntervalsMap.get(second.groupId)?.[second.slot];
      if (ivA && ivB && timeIntervalsOverlap(ivA, ivB)) {
        const gA = ctx.groupMap.get(first.groupId)?.name || 'Guruh 1';
        const gB = ctx.groupMap.get(second.groupId)?.name || 'Guruh 2';
        details.push(
          `${gA} (${first.shift}-smena, ${first.slot + 1}-para) va ${gB} (${second.shift}-smena, ${second.slot + 1}-para) vaqtlari o'zaro kesishgan.`
        );
        addAction('Dars vaqtlarini sozlash', '/settings');
      }
    }
  }

  if (actions.length === 0) {
    addAction("O'qituvchi qoidalari", '/constraints/teacher');
    addAction('Jadvalni qayta yaratish', '/timetable/generate');
  }

  const summary = impossibleFound
    ? "Matematik jihatdan joriy cheklovlar ichida yechim yo'q (bo'sh vaqt yetmaydi)."
    : "Ko'p bosqichli qidiruv ham joriy cheklovlar bilan ziddiyatni to'liq yecha olmadi.";

  if (hints.length === 0) {
    hints.push(
      'Yopiq kun/paralarni tekshiring yoki "Jadvalni qayta yaratish" tugmasini bosing — u hamma guruhni noldan qayta taqsimlaydi.'
    );
  }

  return { summary, details, hints, actions };
}

/**
 * Multi-step BFS ejection chain targeting specific starting unit indices.
 * Finds 2-step, 3-step, and 4-step chains & cycles (A -> B -> C -> empty or A -> B -> C -> A).
 */
function findEjectionChain(
  ctx: FastContext,
  startUnitIdxs: number[],
  baseHard: number,
  deadlineMs: number,
  maxDepth = 4
): { snap: Int16Array; movesCount: number } | null {
  interface ChainNode {
    /** Applied moves as [unitIdx, day, slot] tuples */
    moves: [number, number, number][];
    pendingIdx: number;
    avoidedSlots: Set<string>;
  }

  const queue: ChainNode[] = [];
  const startSnap = saveUnitPositions(ctx);
  let visitedCount = 0;
  const MAX_VISITED = 2200;

  // Seed queue with single-blocker ejections from every conflicting unit
  for (const uIdx of startUnitIdxs) {
    const u = ctx.units[uIdx];
    const excl = new Set([uIdx]);
    for (let d = 0; d < DAY_COUNT; d++) {
      if (ctx.closedDaySet.has(d)) continue;
      for (let s = 0; s < u.pairCount; s++) {
        if (d === u.origDay && s === u.origSlot) continue;
        if (isUnitBlocked(ctx, u, d, s)) continue;
        const blockers = getBlockersAt(ctx, u, d, s, excl);
        if (blockers.length === 0) {
          // Already handled by Tier 1, but return immediately if called standalone
          u.day = d;
          u.slot = s;
          if (countAllHardFast(ctx) < baseHard) {
            const snap = saveUnitPositions(ctx);
            restoreUnitPositions(ctx, startSnap);
            return { snap, movesCount: 1 };
          }
          restoreUnitPositions(ctx, startSnap);
        } else if (blockers.length === 1) {
          queue.push({
            moves: [[uIdx, d, s]],
            pendingIdx: blockers[0],
            avoidedSlots: new Set([`${uIdx}|${d}|${s}`]),
          });
        }
      }
    }
  }

  while (queue.length > 0 && visitedCount < MAX_VISITED) {
    if (nowMs() > deadlineMs) break;
    const node = queue.shift()!;
    visitedCount++;

    // Apply chain moves temporarily
    restoreUnitPositions(ctx, startSnap);
    const movedSet = new Set<number>();
    for (const [mIdx, mD, mS] of node.moves) {
      ctx.units[mIdx].day = mD;
      ctx.units[mIdx].slot = mS;
      movedSet.add(mIdx);
    }

    const pIdx = node.pendingIdx;
    const pUnit = ctx.units[pIdx];
    const pOrigDay = pUnit.day;
    const pOrigSlot = pUnit.slot;

    // Candidate targets for evicted unit: prioritize vacated original slots (closes cycles!), then open days
    const candidates: { d: number; s: number; isVacated: boolean }[] = [];
    for (let d = 0; d < DAY_COUNT; d++) {
      if (ctx.closedDaySet.has(d)) continue;
      for (let s = 0; s < pUnit.pairCount; s++) {
        if (d === pOrigDay && s === pOrigSlot) continue;
        if (isUnitBlocked(ctx, pUnit, d, s)) continue;
        const isVacated = node.moves.some(([mIdx]) => {
          const origU = ctx.units[mIdx];
          if (origU.origDay !== d) return false;
          if (origU.origSlot === s && origU.groupId === pUnit.groupId) return true;
          return (
            origU.personKeys.some((pk) => pUnit.personKeys.includes(pk)) &&
            doGroupSlotsOverlap(ctx, origU.groupId, origU.origSlot, pUnit.groupId, s)
          );
        });
        candidates.push({ d, s, isVacated });
      }
    }
    candidates.sort((a, b) => Number(b.isVacated) - Number(a.isVacated) || a.s - b.s || a.d - b.d);

    for (const cand of candidates) {
      if (nowMs() > deadlineMs) break;
      const blockers = getBlockersAt(ctx, pUnit, cand.d, cand.s, new Set([pIdx]));
      if (blockers.length === 0) {
        pUnit.day = cand.d;
        pUnit.slot = cand.s;
        if (countAllHardFast(ctx) < baseHard) {
          pruneUnnecessaryMoves(ctx, baseHard - 1);
          const snap = saveUnitPositions(ctx);
          const movesCount = countMovedUnits(ctx);
          restoreUnitPositions(ctx, startSnap);
          return { snap, movesCount };
        }
        pUnit.day = pOrigDay;
        pUnit.slot = pOrigSlot;
      } else if (
        blockers.length === 1 &&
        node.moves.length + 1 < maxDepth &&
        !movedSet.has(blockers[0]) &&
        !node.avoidedSlots.has(`${pIdx}|${cand.d}|${cand.s}`)
      ) {
        const nextAvoid = new Set(node.avoidedSlots);
        nextAvoid.add(`${pIdx}|${cand.d}|${cand.s}`);
        queue.push({
          moves: [...node.moves, [pIdx, cand.d, cand.s]],
          pendingIdx: blockers[0],
          avoidedSlots: nextAvoid,
        });
      }
    }
  }

  restoreUnitPositions(ctx, startSnap);
  return null;
}

/**
 * 2-blocker simultaneous ejection: moves A -> (d, s) where 2 blockers (e.g. 1 group + 1 teacher)
 * sit at (d, s), relocating B1 into A's vacated slot (or empty) and B2 into an empty slot.
 */
function findTwoBlockerFix(
  ctx: FastContext,
  startUnitIdxs: number[],
  baseHard: number,
  deadlineMs: number
): { snap: Int16Array; movesCount: number } | null {
  const startSnap = saveUnitPositions(ctx);

  for (const uIdx of startUnitIdxs) {
    if (nowMs() > deadlineMs) break;
    const u = ctx.units[uIdx];
    const uOrigD = u.origDay;
    const uOrigS = u.origSlot;

    for (let d = 0; d < DAY_COUNT; d++) {
      if (ctx.closedDaySet.has(d)) continue;
      for (let s = 0; s < u.pairCount; s++) {
        if (nowMs() > deadlineMs) break;
        if (d === uOrigD && s === uOrigS) continue;
        if (isUnitBlocked(ctx, u, d, s)) continue;

        const blockers = getBlockersAt(ctx, u, d, s, new Set([uIdx]));
        if (blockers.length !== 2) continue;

        const [b1Idx, b2Idx] = blockers;
        const b1 = ctx.units[b1Idx];
        const b2 = ctx.units[b2Idx];

        // Try both orderings (b1 takes A's vacated slot, b2 takes empty — and vice versa)
        const orders: [MoveUnit, MoveUnit][] = [
          [b1, b2],
          [b2, b1],
        ];
        for (const [first, second] of orders) {
          if (isUnitBlocked(ctx, first, uOrigD, uOrigS)) continue;
          restoreUnitPositions(ctx, startSnap);
          u.day = d;
          u.slot = s;
          first.day = uOrigD;
          first.slot = uOrigS;
          // Check first doesn't conflict with anyone except possibly `second`
          const firstBlockers = getBlockersAt(ctx, first, uOrigD, uOrigS, new Set([first.idx, second.idx]));
          if (firstBlockers.length > 0) continue;

          // Relocate `second` to any valid conflict-free slot
          for (let d2 = 0; d2 < DAY_COUNT; d2++) {
            if (ctx.closedDaySet.has(d2)) continue;
            for (let s2 = 0; s2 < second.pairCount; s2++) {
              if (isUnitBlocked(ctx, second, d2, s2)) continue;
              const secBlockers = getBlockersAt(ctx, second, d2, s2, new Set([second.idx]));
              if (secBlockers.length === 0) {
                second.day = d2;
                second.slot = s2;
                if (countAllHardFast(ctx) < baseHard) {
                  pruneUnnecessaryMoves(ctx, baseHard - 1);
                  const snap = saveUnitPositions(ctx);
                  const movesCount = countMovedUnits(ctx);
                  restoreUnitPositions(ctx, startSnap);
                  return { snap, movesCount };
                }
                second.day = second.origDay;
                second.slot = second.origSlot;
              }
            }
          }
        }
      }
    }
  }

  restoreUnitPositions(ctx, startSnap);
  return null;
}

/**
 * Tier 5: Targeted Min-Conflicts + Tabu Search local repair with deterministic restarts.
 * Only ever moves units into unblocked slots; never relaxes closed/blocked constraints!
 * Prunes unnecessary moves afterwards for the smallest clean fix.
 */
function runMinConflictsRepair(
  ctx: FastContext,
  baseHard: number,
  deadlineMs: number,
  targetHard: number = 0,
  seedOffset = 0,
  focusUnitIdxs?: number[]
): { snap: Int16Array; hard: number; movesCount: number } | null {
  const startSnap = saveUnitPositions(ctx);
  let bestSnap: Int16Array | null = null;
  let bestHard = baseHard;
  let bestMoves = Infinity;

  // Build focus neighborhood (2 hops around conflicting units) for fast convergence on large schedules
  const allowedFocus = new Set<number>();
  if (focusUnitIdxs && focusUnitIdxs.length > 0) {
    const frontier = [...focusUnitIdxs];
    for (const f of frontier) allowedFocus.add(f);
    for (let hop = 0; hop < 2; hop++) {
      const curList = Array.from(allowedFocus);
      for (const idx of curList) {
        for (const nb of ctx.units[idx].allNeighbors) allowedFocus.add(nb);
      }
    }
  }

  const MAX_RESTARTS = 10;
  const MAX_STEPS = 140;

  for (let restart = 0; restart < MAX_RESTARTS; restart++) {
    if (nowMs() > deadlineMs) break;
    restoreUnitPositions(ctx, startSnap);
    const rng = mulberry32(20261226 + seedOffset * 97 + restart * 1337);
    const tabu = new Map<string, number>();

    // On later restarts, widen beyond 2-hop focus to full schedule if needed
    const useFocus = allowedFocus.size > 0 && restart < 5;

    for (let step = 0; step < MAX_STEPS; step++) {
      if ((step & 7) === 0 && nowMs() > deadlineMs) break;

      const curHard = countAllHardFast(ctx);
      if (curHard < bestHard) {
        const snapCopy = saveUnitPositions(ctx);
        pruneUnnecessaryMoves(ctx, curHard);
        const prunedMoves = countMovedUnits(ctx);
        const prunedHard = countAllHardFast(ctx);
        if (prunedHard < bestHard || (prunedHard === bestHard && prunedMoves < bestMoves)) {
          bestHard = prunedHard;
          bestMoves = prunedMoves;
          bestSnap = saveUnitPositions(ctx);
        }
        restoreUnitPositions(ctx, snapCopy);
        if (bestHard <= targetHard) {
          restoreUnitPositions(ctx, startSnap);
          return { snap: bestSnap!, hard: bestHard, movesCount: bestMoves };
        }
      }

      const conflicting = getConflictingUnitIndices(ctx);
      if (conflicting.length === 0) break;

      // Pick a conflicting unit (bias toward focus neighborhood early, random for escape)
      const pickPool = useFocus ? conflicting.filter((i) => allowedFocus.has(i)) : conflicting;
      const pool = pickPool.length > 0 ? pickPool : conflicting;
      const uIdx = pool[Math.floor(rng() * pool.length)];
      const u = ctx.units[uIdx];

      const origD = u.day;
      const origS = u.slot;

      // Evaluate all unblocked slots for this unit + 1-step swaps if stuck
      let bestD = -1;
      let bestS = -1;
      let bestScore = Infinity;
      let bestTieCount = 0;

      for (let d = 0; d < DAY_COUNT; d++) {
        if (ctx.closedDaySet.has(d)) continue;
        for (let s = 0; s < u.pairCount; s++) {
          if (d === origD && s === origS) continue;
          if (isUnitBlocked(ctx, u, d, s)) continue;

          const tabuExp = tabu.get(`${uIdx}|${d}|${s}`) ?? -1;
          const isTabu = tabuExp > step;

          const conflictsHere = countUnitConflictsAt(ctx, u, d, s);
          // Allow tabu move ONLY if it achieves 0 conflicts here (aspiration criterion)
          if (isTabu && conflictsHere > 0) continue;

          const soft = computeSoftScoreUnit(ctx, u, d, s);
          const score = conflictsHere * 100 + soft;

          if (score < bestScore - 1e-6) {
            bestScore = score;
            bestD = d;
            bestS = s;
            bestTieCount = 1;
          } else if (Math.abs(score - bestScore) <= 1e-6) {
            bestTieCount++;
            if (rng() < 1 / bestTieCount) {
              bestD = d;
              bestS = s;
            }
          }
        }
      }

      if (bestD === -1) {
        // Fallback: allow moving any neighbor unit out of the way on plateau
        const nbPool = useFocus
          ? u.allNeighbors.filter((n) => allowedFocus.has(n))
          : u.allNeighbors;
        if (nbPool.length === 0) continue;
        const nIdx = nbPool[Math.floor(rng() * nbPool.length)];
        const nb = ctx.units[nIdx];
        let nBestD = -1;
        let nBestS = -1;
        let nBestC = Infinity;
        for (let d = 0; d < DAY_COUNT; d++) {
          if (ctx.closedDaySet.has(d)) continue;
          for (let s = 0; s < nb.pairCount; s++) {
            if ((d === nb.day && s === nb.slot) || isUnitBlocked(ctx, nb, d, s)) continue;
            const c = countUnitConflictsAt(ctx, nb, d, s);
            if (c < nBestC || (c === nBestC && rng() < 0.35)) {
              nBestC = c;
              nBestD = d;
              nBestS = s;
            }
          }
        }
        if (nBestD !== -1) {
          tabu.set(`${nIdx}|${nb.day}|${nb.slot}`, step + 5);
          nb.day = nBestD;
          nb.slot = nBestS;
        }
        continue;
      }

      // Occasionally perform a clean same-group swap with a non-conflicting unit if direct move ties
      const moveScoreC = countUnitConflictsAt(ctx, u, bestD, bestS);
      if (moveScoreC > 0 && rng() < 0.35) {
        const blockers = getBlockersAt(ctx, u, bestD, bestS, new Set([uIdx]));
        if (blockers.length === 1) {
          const b = ctx.units[blockers[0]];
          if (!isUnitBlocked(ctx, b, origD, origS)) {
            tabu.set(`${uIdx}|${origD}|${origS}`, step + 6);
            tabu.set(`${b.idx}|${b.day}|${b.slot}`, step + 6);
            const bd = b.day;
            const bs = b.slot;
            u.day = bd;
            u.slot = bs;
            b.day = origD;
            b.slot = origS;
            continue;
          }
        }
      }

      tabu.set(`${uIdx}|${origD}|${origS}`, step + 6);
      u.day = bestD;
      u.slot = bestS;
    }

    // Check state after the final step of this restart as well
    const endHard = countAllHardFast(ctx);
    if (endHard < bestHard) {
      const snapCopy = saveUnitPositions(ctx);
      pruneUnnecessaryMoves(ctx, endHard);
      const prunedMoves = countMovedUnits(ctx);
      const prunedHard = countAllHardFast(ctx);
      if (prunedHard < bestHard || (prunedHard === bestHard && prunedMoves < bestMoves)) {
        bestHard = prunedHard;
        bestMoves = prunedMoves;
        bestSnap = saveUnitPositions(ctx);
      }
      restoreUnitPositions(ctx, snapCopy);
      if (bestHard <= targetHard) {
        restoreUnitPositions(ctx, startSnap);
        return { snap: bestSnap!, hard: bestHard, movesCount: bestMoves };
      }
    }
  }

  restoreUnitPositions(ctx, startSnap);
  if (bestSnap && bestHard < baseHard) {
    return { snap: bestSnap, hard: bestHard, movesCount: bestMoves };
  }
  return null;
}

/**
 * Tier 1-5 smart solver for a single critical conflict.
 * Guarantees every returned option is verified by `analyze()` and introduces 0 new conflicts.
 */
export function solveConflictSmart(
  params: SmartSolveParams & { conflict: CriticalConflictItem; limit?: number }
): FixSuggestions {
  const {
    conflict,
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints = [],
    options = {},
    analyze,
    limit = 3,
  } = params;

  const current = analyze(timetable);
  const existingIds = new Set(current.criticalConflicts.map((c) => c.id));
  const blocked = { teacher: 0, group: 0, closed: 0 };
  const found: FixOption[] = [];
  const seen = new Set<string>();

  const ctx = buildFastContext({
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints,
    options,
  });

  const baseFastHard = countAllHardFast(ctx);
  const startUnitIdxs = getConflictUnitIndicesForItem(ctx, conflict);
  const startSnap = saveUnitPositions(ctx);

  const registerCandidate = (entries: TimetableEntry[], strategy: FixStrategy): boolean => {
    const moves = diffMoves(timetable, entries);
    if (moves.length === 0) return false;
    const key = moves
      .map((m) => `${m.entryId}>${m.toDay}.${m.toSlot}`)
      .sort()
      .join('|');
    if (seen.has(key)) return false;
    seen.add(key);

    const a = analyze(entries);
    const stillThere = a.criticalConflicts.some((c) => c.id === conflict.id);
    const fresh = a.criticalConflicts.filter((c) => !existingIds.has(c.id));
    if (
      !stillThere &&
      fresh.length === 0 &&
      a.criticalConflicts.length < current.criticalConflicts.length
    ) {
      found.push({
        moves,
        entries,
        hard: a.criticalConflicts.length,
        soft: softTotalOf(a),
        score: a.qualityScore,
        strategy,
        strategyLabel: STRATEGY_LABELS[strategy],
      });
      return true;
    }
    if (fresh.some((c) => c.kind === 'teacher_overlap')) blocked.teacher++;
    else if (fresh.some((c) => c.kind === 'group_overlap')) blocked.group++;
    else if (fresh.length > 0) blocked.closed++;
    return false;
  };

  // Tier 1 & Tier 2: Direct empty-slot unit moves + unit swaps (same-group & cross-group!)
  for (const uIdx of startUnitIdxs) {
    const u = ctx.units[uIdx];
    const uOrigD = u.origDay;
    const uOrigS = u.origSlot;

    for (let d = 0; d < DAY_COUNT; d++) {
      if (ctx.closedDaySet.has(d)) continue;
      for (let s = 0; s < u.pairCount; s++) {
        if (d === uOrigD && s === uOrigS) continue;
        if (isUnitBlocked(ctx, u, d, s)) {
          blocked.closed++;
          continue;
        }
        const blockers = getBlockersAt(ctx, u, d, s, new Set([uIdx]));
        if (blockers.length === 0) {
          restoreUnitPositions(ctx, startSnap);
          u.day = d;
          u.slot = s;
          registerCandidate(materializeEntries(ctx), 'move');
        } else if (blockers.length === 1) {
          const b = ctx.units[blockers[0]];
          if (isUnitBlocked(ctx, b, uOrigD, uOrigS)) {
            blocked.closed++;
            continue;
          }
          restoreUnitPositions(ctx, startSnap);
          const bOrigD = b.day;
          const bOrigS = b.slot;
          u.day = d;
          u.slot = s;
          b.day = uOrigD;
          b.slot = uOrigS;
          const bConflict = countUnitConflictsAt(ctx, b, uOrigD, uOrigS);
          const uConflict = countUnitConflictsAt(ctx, u, d, s);
          if (bConflict === 0 && uConflict === 0) {
            registerCandidate(materializeEntries(ctx), 'swap');
          } else {
            // Track why the direct move/swap failed accurately
            const firstKind = unitsConflictAt(ctx, u, uOrigD, uOrigS, b, bOrigD, bOrigS);
            if (firstKind === 'teacher') blocked.teacher++;
            else blocked.group++;
          }
        } else {
          // Track dominant blocking reason
          let hasTeacher = false;
          for (const bIdx of blockers) {
            const b = ctx.units[bIdx];
            if (unitsConflictAt(ctx, u, d, s, b, b.day, b.slot) === 'teacher') {
              hasTeacher = true;
              break;
            }
          }
          if (hasTeacher) blocked.teacher++;
          else blocked.group++;
        }
      }
    }
  }
  restoreUnitPositions(ctx, startSnap);

  // If no Tier 1/2 found (or we want richer options), try Tier 3 (2-blocker swap+evict) and Tier 4 (BFS ejection chain)
  if (found.length < limit) {
    const chainDeadline = nowMs() + 220;
    const bfs = findEjectionChain(ctx, startUnitIdxs, baseFastHard, chainDeadline, 4);
    if (bfs) {
      restoreUnitPositions(ctx, bfs.snap);
      registerCandidate(materializeEntries(ctx), 'chain');
      restoreUnitPositions(ctx, startSnap);
    }

    if (found.length < limit && nowMs() < chainDeadline) {
      const twoBlk = findTwoBlockerFix(ctx, startUnitIdxs, baseFastHard, chainDeadline);
      if (twoBlk) {
        restoreUnitPositions(ctx, twoBlk.snap);
        registerCandidate(materializeEntries(ctx), 'chain');
        restoreUnitPositions(ctx, startSnap);
      }
    }
  }

  // Tier 5: Targeted Min-Conflicts + Tabu repair (for tightly knotted cross-shift deadlocks!)
  if (found.length === 0) {
    const repairDeadline = nowMs() + 340;
    const repaired = runMinConflictsRepair(
      ctx,
      baseFastHard,
      repairDeadline,
      Math.max(0, baseFastHard - 1),
      0,
      startUnitIdxs
    );
    if (repaired) {
      restoreUnitPositions(ctx, repaired.snap);
      registerCandidate(materializeEntries(ctx), 'repair');
      restoreUnitPositions(ctx, startSnap);
    }
  }

  // Tier 5b: If still 0 found and there are >1 conflicting entries, allow solving ALL remaining hard conflicts together
  if (found.length === 0 && current.criticalConflicts.length > 0) {
    const repairDeadline = nowMs() + 280;
    const fullRepaired = runMinConflictsRepair(ctx, baseFastHard, repairDeadline, 0, 77);
    if (fullRepaired) {
      restoreUnitPositions(ctx, fullRepaired.snap);
      registerCandidate(materializeEntries(ctx), 'repair');
      restoreUnitPositions(ctx, startSnap);
    }
  }

  found.sort(
    (a, b) =>
      a.hard - b.hard ||
      a.soft - b.soft ||
      a.moves.length - b.moves.length ||
      a.moves[0].toSlot - b.moves[0].toSlot ||
      a.moves[0].toDay - b.moves[0].toDay
  );

  const diagnosis = found.length === 0 ? diagnoseConflict(ctx, conflict) : null;
  return { options: found.slice(0, limit), blocked, diagnosis };
}

/**
 * Backward-compatible wrapper used by existing callers.
 */
export function suggestFixes(params: {
  conflict: CriticalConflictItem;
  timetable: TimetableEntry[];
  analyze: (t: TimetableEntry[]) => ConflictAnalysis;
  groupOfLesson: (lessonId: string) => string | undefined;
  pairCount: number;
  closedDays: number[];
  limit?: number;
  lessons?: Lesson[];
  teachers?: Teacher[];
  groups?: Group[];
  rooms?: Room[];
  subjects?: Subject[];
  constraints?: Constraint[];
  options?: ScheduleRuleOptions;
}): FixSuggestions {
  if (params.lessons && params.teachers && params.groups && params.subjects) {
    return solveConflictSmart({
      conflict: params.conflict,
      timetable: params.timetable,
      lessons: params.lessons,
      teachers: params.teachers,
      groups: params.groups,
      rooms: params.rooms || [],
      subjects: params.subjects,
      constraints: params.constraints,
      options: params.options || {
        pairCount: params.pairCount,
        closedDays: params.closedDays,
      },
      analyze: params.analyze,
      limit: params.limit,
    });
  }

  // Fallback minimal single-move/swap path when caller only passed groupOfLesson
  const { conflict, timetable, analyze, groupOfLesson, pairCount, closedDays, limit = 3 } = params;
  const current = analyze(timetable);
  const existing = new Set(current.criticalConflicts.map((c) => c.id));
  const blocked = { teacher: 0, group: 0, closed: 0 };
  const found: FixOption[] = [];
  const seen = new Set<string>();

  const tryEntries = (next: TimetableEntry[], strategy: FixStrategy) => {
    const moves = diffMoves(timetable, next);
    if (moves.length === 0) return;
    const key = moves
      .map((m) => `${m.entryId}>${m.toDay}.${m.toSlot}`)
      .sort()
      .join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const a = analyze(next);
    const fresh = a.criticalConflicts.filter((c) => !existing.has(c.id));
    const stillThere = a.criticalConflicts.some((c) => c.id === conflict.id);
    if (!stillThere && fresh.length === 0 && a.criticalConflicts.length < current.criticalConflicts.length) {
      found.push({
        moves,
        entries: next,
        hard: a.criticalConflicts.length,
        soft: softTotalOf(a),
        score: a.qualityScore,
        strategy,
        strategyLabel: STRATEGY_LABELS[strategy],
      });
      return;
    }
    if (fresh.some((c) => c.kind === 'teacher_overlap')) blocked.teacher++;
    else if (fresh.some((c) => c.kind === 'group_overlap')) blocked.group++;
    else if (fresh.length > 0) blocked.closed++;
  };

  for (const entryId of conflict.entryIds) {
    const entry = timetable.find((e) => e.id === entryId);
    if (!entry) continue;
    const unit = new Set(
      timetable
        .filter((e) => e.lessonId === entry.lessonId && e.day === entry.day && e.slot === entry.slot)
        .map((e) => e.id)
    );
    const groupId = groupOfLesson(entry.lessonId);
    for (let day = 0; day < DAY_COUNT; day++) {
      if (closedDays.includes(day)) continue;
      for (let slot = 0; slot < pairCount; slot++) {
        if (day === entry.day && slot === entry.slot) continue;
        const moved = timetable.map((e) => (unit.has(e.id) ? { ...e, day, slot } : e));
        tryEntries(moved, 'move');
        const occupied = timetable.filter(
          (e) => e.day === day && e.slot === slot && groupOfLesson(e.lessonId) === groupId
        );
        if (occupied.length > 0) {
          const ids = new Set(occupied.map((e) => e.id));
          tryEntries(
            moved.map((e) => (ids.has(e.id) ? { ...e, day: entry.day, slot: entry.slot } : e)),
            'swap'
          );
        }
      }
    }
  }

  found.sort(
    (a, b) =>
      a.hard - b.hard ||
      a.soft - b.soft ||
      a.moves.length - b.moves.length ||
      a.moves[0].toSlot - b.moves[0].toSlot ||
      a.moves[0].toDay - b.moves[0].toDay
  );
  return { options: found.slice(0, limit), blocked, diagnosis: null };
}

/**
 * Smart multi-step solver for ALL critical conflicts AND soft gaps/duplicates.
 * Strictly respects closed days & blocked slots and never returns a worse timetable.
 */
export function solveAllConflictsSmart(params: SmartSolveParams): {
  entries: TimetableEntry[];
  movedCount: number;
  beforeHard: number;
  afterHard: number;
  beforeSoft: number;
  afterSoft: number;
  beforeScore: number;
  afterScore: number;
} {
  const {
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints = [],
    options = {},
    analyze,
  } = params;

  const before = analyze(timetable);
  const beforeHard = before.criticalConflicts.length;
  const beforeSoft = softTotalOf(before);

  if (timetable.length === 0) {
    return {
      entries: timetable,
      movedCount: 0,
      beforeHard: 0,
      afterHard: 0,
      beforeSoft: 0,
      afterSoft: 0,
      beforeScore: 0,
      afterScore: 0,
    };
  }

  const ctx = buildFastContext({
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints,
    options,
  });

  const hardDeadline = nowMs() + 550;

  // Phase 1: Iteratively resolve hard conflicts (1-move -> 1-swap -> 2-blocker -> BFS chain -> Min-Conflicts)
  let guard = 0;
  while (guard < 16 && nowMs() < hardDeadline) {
    guard++;
    const curFastHard = countAllHardFast(ctx);
    if (curFastHard === 0) break;
    const conflicting = getConflictingUnitIndices(ctx);
    if (conflicting.length === 0) break;

    let improved = false;
    const snapBefore = saveUnitPositions(ctx);

    // 1a. Best direct conflict-free move
    for (const uIdx of conflicting) {
      const u = ctx.units[uIdx];
      let bestD = -1;
      let bestS = -1;
      let bestSoft = Infinity;
      for (let d = 0; d < DAY_COUNT; d++) {
        if (ctx.closedDaySet.has(d)) continue;
        for (let s = 0; s < u.pairCount; s++) {
          if ((d === u.day && s === u.slot) || isUnitBlocked(ctx, u, d, s)) continue;
          if (getBlockersAt(ctx, u, d, s, new Set([uIdx])).length === 0) {
            const sf = computeSoftScoreUnit(ctx, u, d, s);
            if (sf < bestSoft) {
              bestSoft = sf;
              bestD = d;
              bestS = s;
            }
          }
        }
      }
      if (bestD !== -1) {
        u.day = bestD;
        u.slot = bestS;
        if (countAllHardFast(ctx) < curFastHard) {
          improved = true;
          break;
        }
        restoreUnitPositions(ctx, snapBefore);
      }
    }
    if (improved) continue;

    // 1b. Safe 2-unit swap (same-group & cross-group, SplitTeaching supported!)
    for (const uIdx of conflicting) {
      if (improved || nowMs() > hardDeadline) break;
      const u = ctx.units[uIdx];
      const uD = u.day;
      const uS = u.slot;
      for (let d = 0; d < DAY_COUNT && !improved; d++) {
        if (ctx.closedDaySet.has(d)) continue;
        for (let s = 0; s < u.pairCount && !improved; s++) {
          if ((d === uD && s === uS) || isUnitBlocked(ctx, u, d, s)) continue;
          const blockers = getBlockersAt(ctx, u, d, s, new Set([uIdx]));
          if (blockers.length !== 1) continue;
          const b = ctx.units[blockers[0]];
          if (isUnitBlocked(ctx, b, uD, uS)) continue;
          const bD = b.day;
          const bS = b.slot;
          u.day = d;
          u.slot = s;
          b.day = uD;
          b.slot = uS;
          if (countAllHardFast(ctx) < curFastHard) {
            improved = true;
          } else {
            u.day = uD;
            u.slot = uS;
            b.day = bD;
            b.slot = bS;
          }
        }
      }
    }
    if (improved) continue;

    // 1c. BFS ejection chain (up to depth 4)
    const bfs = findEjectionChain(ctx, conflicting, curFastHard, Math.min(hardDeadline, nowMs() + 220), 4);
    if (bfs) {
      restoreUnitPositions(ctx, bfs.snap);
      continue;
    }

    // 1d. Simultaneous 2-blocker relocation
    const twoBlk = findTwoBlockerFix(ctx, conflicting, curFastHard, Math.min(hardDeadline, nowMs() + 180));
    if (twoBlk) {
      restoreUnitPositions(ctx, twoBlk.snap);
      continue;
    }

    // 1e. Targeted Min-Conflicts + Tabu repair
    const repaired = runMinConflictsRepair(ctx, curFastHard, hardDeadline, 0, guard, conflicting);
    if (repaired) {
      restoreUnitPositions(ctx, repaired.snap);
      continue;
    }

    break;
  }

  // Phase 2: Polish soft gaps & same-day duplicates WITHOUT ever increasing hard conflicts
  const afterP1Entries = materializeEntries(ctx);
  const afterP1Analysis = analyze(afterP1Entries);
  let bestHard = afterP1Analysis.criticalConflicts.length;
  let bestSoft = softTotalOf(afterP1Analysis);
  let bestEntries = afterP1Entries;
  let bestAnalysis = afterP1Analysis;

  const softDeadline = nowMs() + 260;
  let softStep = 0;
  while (bestSoft > 0 && softStep < 24 && nowMs() < softDeadline) {
    softStep++;
    let improvedSoft = false;

    for (let uIdx = 0; uIdx < ctx.units.length && !improvedSoft && nowMs() < softDeadline; uIdx++) {
      const u = ctx.units[uIdx];
      if (unitHasConflictNow(ctx, u)) continue;
      const curSoftU = computeSoftScoreUnit(ctx, u, u.day, u.slot);
      if (curSoftU < 1.5) continue;

      const uD = u.day;
      const uS = u.slot;

      // Try direct empty-slot improvement first
      let bestTarget: { d: number; s: number; score: number } | null = null;
      for (let d = 0; d < DAY_COUNT; d++) {
        if (ctx.closedDaySet.has(d)) continue;
        for (let s = 0; s < u.pairCount; s++) {
          if ((d === uD && s === uS) || isUnitBlocked(ctx, u, d, s)) continue;
          if (countUnitConflictsAt(ctx, u, d, s) > 0) continue;
          const sc = computeSoftScoreUnit(ctx, u, d, s);
          if (sc + 0.5 < curSoftU && (!bestTarget || sc < bestTarget.score)) {
            bestTarget = { d, s, score: sc };
          }
        }
      }

      if (bestTarget) {
        u.day = bestTarget.d;
        u.slot = bestTarget.s;
        const candEntries = materializeEntries(ctx);
        const candA = analyze(candEntries);
        const candSoft = softTotalOf(candA);
        if (candA.criticalConflicts.length <= bestHard && candSoft < bestSoft) {
          bestHard = candA.criticalConflicts.length;
          bestSoft = candSoft;
          bestEntries = candEntries;
          bestAnalysis = candA;
          improvedSoft = true;
          break;
        }
        u.day = uD;
        u.slot = uS;
      }

      // Try same-group swap that lowers total soft gaps/duplicates
      for (const bIdx of u.sameGroupSet) {
        const b = ctx.units[bIdx];
        if (b.day === uD && b.slot === uS) continue;
        const bD = b.day;
        const bS = b.slot;
        if (isUnitBlocked(ctx, u, bD, bS) || isUnitBlocked(ctx, b, uD, uS)) continue;
        u.day = bD;
        u.slot = bS;
        b.day = uD;
        b.slot = uS;
        if (countUnitConflictsAt(ctx, u, bD, bS) === 0 && countUnitConflictsAt(ctx, b, uD, uS) === 0) {
          const candEntries = materializeEntries(ctx);
          const candA = analyze(candEntries);
          const candSoft = softTotalOf(candA);
          if (candA.criticalConflicts.length <= bestHard && candSoft < bestSoft) {
            bestHard = candA.criticalConflicts.length;
            bestSoft = candSoft;
            bestEntries = candEntries;
            bestAnalysis = candA;
            improvedSoft = true;
            break;
          }
        }
        u.day = uD;
        u.slot = uS;
        b.day = bD;
        b.slot = bS;
      }
    }

    if (!improvedSoft) break;
  }

  // Never return a worse timetable than we started with
  const genuinelyImproved =
    bestHard < beforeHard || (bestHard === beforeHard && bestSoft < beforeSoft);

  if (!genuinelyImproved) {
    resetUnitsToOrigin(ctx);
    return {
      entries: timetable,
      movedCount: 0,
      beforeHard,
      afterHard: beforeHard,
      beforeSoft,
      afterSoft: beforeSoft,
      beforeScore: before.qualityScore,
      afterScore: before.qualityScore,
    };
  }

  const moves = diffMoves(timetable, bestEntries);
  return {
    entries: bestEntries,
    movedCount: moves.length,
    beforeHard,
    afterHard: bestHard,
    beforeSoft,
    afterSoft: bestSoft,
    beforeScore: before.qualityScore,
    afterScore: bestAnalysis.qualityScore,
  };
}

/**
 * Targeted smart fix for a single soft conflict (teacher gap, empty 1-3 para, or same-day duplicate).
 * Moves/swaps only relevant units and verifies hard count never increases and soft count strictly decreases.
 */
export function solveSoftConflictSmart(
  params: SmartSolveParams & { soft: SoftConflictItem }
): FixOption | null {
  const {
    soft,
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints = [],
    options = {},
    analyze,
  } = params;

  const before = analyze(timetable);
  const beforeHard = before.criticalConflicts.length;
  const beforeSoft = softTotalOf(before);

  const ctx = buildFastContext({
    timetable,
    lessons,
    teachers,
    groups,
    subjects,
    constraints,
    options,
  });

  // Identify relevant units on that day (group or teacher)
  let teacherId: string | null = null;
  if (soft.kind === 'teacher_gap' && soft.id.startsWith('tg-')) {
    teacherId = soft.id.slice(3, soft.id.lastIndexOf('|'));
  }

  const targets = ctx.units.filter((u) => {
    if (soft.day !== undefined && u.day !== soft.day) return false;
    if (soft.groupId) return u.groupId === soft.groupId;
    if (teacherId) return u.lesson.teacherIds.includes(teacherId);
    return false;
  });
  if (targets.length === 0) return null;

  const startSnap = saveUnitPositions(ctx);
  let bestOption: FixOption | null = null;

  const tryCommit = (strategy: FixStrategy) => {
    const entries = materializeEntries(ctx);
    const a = analyze(entries);
    const hard = a.criticalConflicts.length;
    const sf = softTotalOf(a);
    if (hard > beforeHard) return;
    const targetGone = !a.softConflicts.some((s) => s.id === soft.id);
    if ((hard < beforeHard || sf < beforeSoft) && (targetGone || sf < beforeSoft)) {
      const moves = diffMoves(timetable, entries);
      if (moves.length === 0) return;
      if (
        !bestOption ||
        sf < bestOption.soft ||
        (sf === bestOption.soft && moves.length < bestOption.moves.length)
      ) {
        bestOption = {
          moves,
          entries,
          hard,
          soft: sf,
          score: a.qualityScore,
          strategy,
          strategyLabel: STRATEGY_LABELS[strategy],
        };
      }
    }
  };

  for (const u of targets) {
    const uD = u.origDay;
    const uS = u.origSlot;
    for (let d = 0; d < DAY_COUNT; d++) {
      if (ctx.closedDaySet.has(d)) continue;
      for (let s = 0; s < u.pairCount; s++) {
        if ((d === uD && s === uS) || isUnitBlocked(ctx, u, d, s)) continue;
        const blockers = getBlockersAt(ctx, u, d, s, new Set([u.idx]));
        if (blockers.length === 0) {
          restoreUnitPositions(ctx, startSnap);
          u.day = d;
          u.slot = s;
          tryCommit('move');
        } else if (blockers.length === 1) {
          const b = ctx.units[blockers[0]];
          if (isUnitBlocked(ctx, b, uD, uS)) continue;
          restoreUnitPositions(ctx, startSnap);
          u.day = d;
          u.slot = s;
          b.day = uD;
          b.slot = uS;
          if (countUnitConflictsAt(ctx, u, d, s) === 0 && countUnitConflictsAt(ctx, b, uD, uS) === 0) {
            tryCommit('swap');
          }
        }
      }
    }
  }

  restoreUnitPositions(ctx, startSnap);
  return bestOption;
}

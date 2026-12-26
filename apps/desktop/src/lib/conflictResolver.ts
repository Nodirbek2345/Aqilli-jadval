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
import {
  DEFAULT_PAIRS_PER_DAY,
  getGroupPairSlots,
  getSlotIntervalMinutes,
  timeIntervalsOverlap,
  type BlockedEntitySlot,
  type BlockedTeacherGroupSlot,
  type ShiftPairSlots,
  type TimeIntervalMinutes,
} from './scheduleConfig';

export const SCHEDULE_DAYS = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
] as const;

export const SLOTS_PER_DAY = DEFAULT_PAIRS_PER_DAY;

export interface ScheduleRuleOptions {
  pairCount?: number;
  closedDays?: number[];
  blockedTeacherSlots?: BlockedEntitySlot[];
  blockedTeacherGroupSlots?: BlockedTeacherGroupSlot[];
  blockedSubjectSlots?: BlockedEntitySlot[];
  blockedGroupSlots?: BlockedEntitySlot[];
  preferEarlyDays?: boolean;
  shiftPairSlots?: Partial<ShiftPairSlots>;
  groupPairSlots?: Record<string, PairSlotConfig[]>;
  groupPairSlotsMap?: Record<string, PairSlotConfig[]>;
  legacyPairSlots?: PairSlotConfig[];
}

type GroupSlotsResolver = (groupId: string) => PairSlotConfig[] | null;

function createGroupSlotsResolver(
  groupMap: Map<string, Group>,
  options: ScheduleRuleOptions
): GroupSlotsResolver {
  const hasTimeConfig = Boolean(
    options.groupPairSlotsMap || options.shiftPairSlots || options.groupPairSlots || options.legacyPairSlots
  );
  if (!hasTimeConfig) return () => null;
  return (groupId: string) => {
    if (options.groupPairSlotsMap && Array.isArray(options.groupPairSlotsMap[groupId]) && options.groupPairSlotsMap[groupId].length > 0) {
      return options.groupPairSlotsMap[groupId];
    }
    const g = groupMap.get(groupId);
    return getGroupPairSlots(
      g || { id: groupId, shift: 1 },
      options.shiftPairSlots,
      options.groupPairSlots,
      options.legacyPairSlots
    );
  };
}

function getEffectivePairCount(
  groupId: string,
  resolver: GroupSlotsResolver,
  fallbackCount: number
): number {
  const slots = resolver(groupId);
  if (slots && slots.length > 0) return slots.length;
  return Math.max(1, fallbackCount);
}

function intervalsOrSlotsOverlap(
  groupA: string,
  slotA: number,
  groupB: string,
  slotB: number,
  resolver: GroupSlotsResolver
): boolean {
  const slotsA = resolver(groupA);
  const slotsB = resolver(groupB);
  const ivA = getSlotIntervalMinutes(slotsA, slotA);
  const ivB = getSlotIntervalMinutes(slotsB, slotB);
  if (ivA && ivB) {
    return timeIntervalsOverlap(ivA, ivB);
  }
  return slotA === slotB;
}

function formatIntervalLabel(
  groupId: string,
  slot: number,
  resolver: GroupSlotsResolver
): string {
  const slots = resolver(groupId);
  const s = slots?.[slot];
  if (s && s.start && s.end) return `${s.start}–${s.end}`;
  return `${slot + 1}-para`;
}

const MAX_BREAK_MINUTES_BEFORE_GAP = 30;

function computeTeacherGapsFromEntries(
  items: { slot: number; iv: TimeIntervalMinutes | null }[]
): number {
  if (items.length < 2) return 0;
  const allHaveTimes = items.every((x) => x.iv !== null);
  if (!allHaveTimes) {
    return computeGaps(items.map((x) => x.slot));
  }
  const sorted = [...items].sort((a, b) => a.iv!.start - b.iv!.start);
  // Merge overlapping/back-to-back intervals, count gaps strictly larger than standard break
  let gaps = 0;
  let maxEnd = sorted[0].iv!.end;
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i].iv!;
    if (cur.start - maxEnd > MAX_BREAK_MINUTES_BEFORE_GAP) {
      gaps++;
    }
    if (cur.end > maxEnd) maxEnd = cur.end;
  }
  return gaps;
}

export type HardConflictKind =
  | 'teacher_overlap'
  | 'room_overlap'
  | 'group_overlap'
  | 'room_capacity'
  | 'closed_day'
  | 'teacher_unavailable'
  | 'subject_unavailable'
  | 'group_unavailable';

export type SoftConflictKind =
  | 'teacher_gap'
  | 'group_gap'
  | 'morning_gap'
  | 'subject_same_day';

function splitIndividualTeacherNames(raw: string): { key: string; display: string }[] {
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

function computeMorningAndInternalGaps(slotList: number[]): { count: number; missing: number[]; maxSlot: number } {
  if (slotList.length === 0) return { count: 0, missing: [], maxSlot: -1 };
  const set = new Set(slotList);
  const maxSlot = Math.max(...set);
  const missing: number[] = [];
  for (let s = 0; s < maxSlot; s++) {
    if (!set.has(s)) missing.push(s);
  }
  return { count: missing.length, missing, maxSlot };
}

export interface CriticalConflictItem {
  id: string;
  kind: HardConflictKind;
  type: string;
  description: string;
  day: number;
  slot: number;
  entryIds: string[];
  groupId?: string;
}

export interface SoftConflictItem {
  id: string;
  kind: SoftConflictKind;
  type: string;
  description: string;
  count: number;
  day?: number;
  groupId?: string;
}

export interface ConflictAnalysis {
  criticalConflicts: CriticalConflictItem[];
  softConflicts: SoftConflictItem[];
  recommendations: string[];
  cellConflicts: Map<string, string[]>;
  qualityScore: number;
  teacherGapCount: number;
  groupGapCount: number;
  sameDayDuplicateCount: number;
}

export interface PlacementSuggestion {
  day: number;
  slot: number;
  roomId: string;
  softPenalty: number;
  sameDayDuplicate: boolean;
}

export interface AutoResolveResult {
  entries: TimetableEntry[];
  movedCount: number;
  beforeHard: number;
  afterHard: number;
  beforeSoft: number;
  afterSoft: number;
  beforeScore: number;
  afterScore: number;
}

export function getAllowedConsecutiveSubjectIds(constraints: Constraint[]): Set<string> {
  const allowed = new Set<string>();
  for (const c of constraints) {
    if (c.isActive && c.type === 'consecutive_lessons' && c.params?.subjectId) {
      allowed.add(c.params.subjectId);
    }
  }
  return allowed;
}

function canShareGroupSlot(a: Lesson, b: Lesson): boolean {
  return (
    a.teachingMode === 'SplitTeaching' &&
    b.teachingMode === 'SplitTeaching' &&
    a.subjectId === b.subjectId
  );
}

function pushCellConflict(map: Map<string, string[]>, entryId: string, msg: string) {
  const list = map.get(entryId);
  if (list) {
    if (!list.includes(msg)) list.push(msg);
  } else {
    map.set(entryId, [msg]);
  }
}

function computeGaps(slotList: number[]): number {
  if (slotList.length < 2) return 0;
  let mask = 0;
  let min = Infinity;
  let max = -Infinity;
  let unique = 0;
  for (const s of slotList) {
    if (s >= 0 && s < 31) {
      const bit = 1 << s;
      if ((mask & bit) === 0) {
        mask |= bit;
        unique++;
        if (s < min) min = s;
        if (s > max) max = s;
      }
    }
  }
  if (unique < 2) return 0;
  return max - min + 1 - unique;
}

export function analyzeTimetableConflicts(
  timetable: TimetableEntry[],
  lessons: Lesson[],
  teachers: Teacher[],
  groups: Group[],
  rooms: Room[],
  subjects: Subject[],
  constraints: Constraint[] = [],
  options: ScheduleRuleOptions = {}
): ConflictAnalysis {
  const criticalConflicts: CriticalConflictItem[] = [];
  const softConflicts: SoftConflictItem[] = [];
  const recommendations: string[] = [];
  const cellConflicts = new Map<string, string[]>();

  if (timetable.length === 0) {
    return {
      criticalConflicts,
      softConflicts,
      recommendations,
      cellConflicts,
      qualityScore: 0,
      teacherGapCount: 0,
      groupGapCount: 0,
      sameDayDuplicateCount: 0,
    };
  }

  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const teacherNameMap = new Map(teachers.map((x) => [x.id, x.name]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  void rooms;
  const subjectNameMap = new Map(subjects.map((s) => [s.id, s.name]));
  const slotsResolver = createGroupSlotsResolver(groupMap, options);
  const allowedConsecutive = getAllowedConsecutiveSubjectIds(constraints);
  const closedDaySet = new Set(options.closedDays || []);
  const blockedTeacherSet = new Set(
    (options.blockedTeacherSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );

  // Index entries by (day, slot) for group overlaps and by day+teacher for real-time teacher overlaps
  const byDaySlot = new Map<string, TimetableEntry[]>();
  const teacherDayEntries = new Map<string, { display: string; day: number; items: { entry: TimetableEntry; lesson: Lesson; iv: TimeIntervalMinutes | null }[] }>();
  const teacherDaySlots = new Map<string, { slot: number; iv: TimeIntervalMinutes | null }[]>();
  const groupDaySlots = new Map<string, number[]>();
  const subjectGroupDay = new Map<string, { count: number; day: number; groupId: string; subjectId: string }>();
  const seenSplitSubjSlot = new Set<string>();

  for (const e of timetable) {
    const key = `${e.day}-${e.slot}`;
    const list = byDaySlot.get(key);
    if (list) list.push(e);
    else byDaySlot.set(key, [e]);

    const lesson = lessonMap.get(e.lessonId);
    if (!lesson) continue;

    // Closed weekday check
    if (closedDaySet.has(e.day)) {
      const dayName = SCHEDULE_DAYS[e.day] || `Kun ${e.day + 1}`;
      const msg = `${dayName} kuni yopiq qilib belgilangan`;
      pushCellConflict(cellConflicts, e.id, msg);
      criticalConflicts.push({
        id: `closed-${e.id}`,
        kind: 'closed_day',
        type: 'Yopiq hafta kuniga qo‘yilgan dars',
        description: `${groupMap.get(lesson.groupId)?.name || 'Guruh'}: ${subjectNameMap.get(lesson.subjectId) || 'Fan'} (${dayName}, ${e.slot + 1}-para)`,
        day: e.day,
        slot: e.slot,
        entryIds: [e.id],
        groupId: lesson.groupId,
      });
    }

    // Blocked group check
    if (blockedGroupSet.has(`${lesson.groupId}|${e.day}|${e.slot}`)) {
      const gName = groupMap.get(lesson.groupId)?.name || 'Guruh';
      const dayName = SCHEDULE_DAYS[e.day] || `Kun ${e.day + 1}`;
      const msg = `${gName} guruhi uchun ${dayName}, ${e.slot + 1}-para yopilgan`;
      pushCellConflict(cellConflicts, e.id, msg);
      criticalConflicts.push({
        id: `gblock-${e.id}`,
        kind: 'group_unavailable',
        type: 'Yopilgan guruh vaqtiga qo‘yilgan dars',
        description: msg,
        day: e.day,
        slot: e.slot,
        entryIds: [e.id],
        groupId: lesson.groupId,
      });
    }

    // Blocked teacher check (global, shift-scoped, or group-specific)
    const entryShift = groupMap.get(lesson.groupId)?.shift === 2 ? 2 : 1;
    for (const tid of lesson.teacherIds) {
      if (
        blockedTeacherSet.has(`${tid}|${e.day}|${e.slot}`) ||
        blockedTeacherSet.has(`${tid}|s${entryShift}|${e.day}|${e.slot}`)
      ) {
        const tName = teacherNameMap.get(tid) || "O'qituvchi";
        const dayName = SCHEDULE_DAYS[e.day] || `Kun ${e.day + 1}`;
        const msg = `${tName} ${dayName}, ${e.slot + 1}-parada yopilgan`;
        pushCellConflict(cellConflicts, e.id, msg);
        criticalConflicts.push({
          id: `tblock-${e.id}-${tid}`,
          kind: 'teacher_unavailable',
          type: "Yopilgan o'qituvchi vaqtiga qo‘yilgan dars",
          description: msg,
          day: e.day,
          slot: e.slot,
          entryIds: [e.id],
          groupId: lesson.groupId,
        });
      } else if (blockedTeacherGroupSet.has(`${tid}|${lesson.groupId}|${e.day}|${e.slot}`)) {
        const tName = teacherNameMap.get(tid) || "O'qituvchi";
        const gName = groupMap.get(lesson.groupId)?.name || 'Guruh';
        const dayName = SCHEDULE_DAYS[e.day] || `Kun ${e.day + 1}`;
        const msg = `${tName} ${gName} guruhi uchun ${dayName}, ${e.slot + 1}-parada yopilgan`;
        pushCellConflict(cellConflicts, e.id, msg);
        criticalConflicts.push({
          id: `tgblock-${e.id}-${tid}`,
          kind: 'teacher_unavailable',
          type: "Yopilgan o'qituvchi (guruh bo'yicha) vaqti",
          description: msg,
          day: e.day,
          slot: e.slot,
          entryIds: [e.id],
          groupId: lesson.groupId,
        });
      }
    }

    // Blocked subject check (global or shift-scoped)
    if (
      blockedSubjectSet.has(`${lesson.subjectId}|${e.day}|${e.slot}`) ||
      blockedSubjectSet.has(`${lesson.subjectId}|s${entryShift}|${e.day}|${e.slot}`)
    ) {
      const sName = subjectNameMap.get(lesson.subjectId) || 'Fan';
      const dayName = SCHEDULE_DAYS[e.day] || `Kun ${e.day + 1}`;
      const msg = `"${sName}" fani ${dayName}, ${e.slot + 1}-parada yopilgan`;
      pushCellConflict(cellConflicts, e.id, msg);
      criticalConflicts.push({
        id: `sblock-${e.id}`,
        kind: 'subject_unavailable',
        type: 'Yopilgan fan vaqtiga qo‘yilgan dars',
        description: msg,
        day: e.day,
        slot: e.slot,
        entryIds: [e.id],
        groupId: lesson.groupId,
      });
    }

    // Room capacity & overlap checks intentionally disabled (Xonalar section removed)

    // Soft-analysis indexes
    const entryIv = getSlotIntervalMinutes(slotsResolver(lesson.groupId), e.slot);
    const seenPersonInLesson = new Set<string>();
    for (const tid of lesson.teacherIds) {
      const tk = `${tid}|${e.day}`;
      const arr = teacherDaySlots.get(tk);
      if (arr) arr.push({ slot: e.slot, iv: entryIv });
      else teacherDaySlots.set(tk, [{ slot: e.slot, iv: entryIv }]);

      const tName = teacherNameMap.get(tid) || '';
      const parts = splitIndividualTeacherNames(tName);
      if (parts.length === 0) {
        if (tName.trim().toLowerCase() === 'vakant') continue;
        const pk = `id:${tid}`;
        if (!seenPersonInLesson.has(pk)) {
          seenPersonInLesson.add(pk);
          const bucketKey = `${e.day}|${pk}`;
          const cur = teacherDayEntries.get(bucketKey);
          if (cur) cur.items.push({ entry: e, lesson, iv: entryIv });
          else teacherDayEntries.set(bucketKey, { display: tName || "O'qituvchi", day: e.day, items: [{ entry: e, lesson, iv: entryIv }] });
        }
      } else {
        for (const p of parts) {
          if (!seenPersonInLesson.has(p.key)) {
            seenPersonInLesson.add(p.key);
            const bucketKey = `${e.day}|${p.key}`;
            const cur = teacherDayEntries.get(bucketKey);
            if (cur) cur.items.push({ entry: e, lesson, iv: entryIv });
            else teacherDayEntries.set(bucketKey, { display: p.display, day: e.day, items: [{ entry: e, lesson, iv: entryIv }] });
          }
        }
      }
    }

    const gk = `${lesson.groupId}|${e.day}`;
    const gArr = groupDaySlots.get(gk);
    if (gArr) gArr.push(e.slot);
    else groupDaySlots.set(gk, [e.slot]);

    if (!allowedConsecutive.has(lesson.subjectId)) {
      let countIt = true;
      if (lesson.teachingMode === 'SplitTeaching') {
        const spKey = `${lesson.groupId}|${lesson.subjectId}|${e.day}|${e.slot}`;
        if (seenSplitSubjSlot.has(spKey)) countIt = false;
        else seenSplitSubjSlot.add(spKey);
      }
      if (countIt) {
        const sk = `${lesson.groupId}|${lesson.subjectId}|${e.day}`;
        const cur = subjectGroupDay.get(sk);
        if (cur) cur.count++;
        else {
          subjectGroupDay.set(sk, {
            count: 1,
            day: e.day,
            groupId: lesson.groupId,
            subjectId: lesson.subjectId,
          });
        }
      }
    }
  }

  // Detect TEACHER overlaps by actual time interval (a.start < b.end && b.start < a.end) on the same day
  for (const [bucketKey, { display, day, items }] of teacherDayEntries) {
    if (items.length < 2) continue;
    const dayName = SCHEDULE_DAYS[day] || `Kun ${day + 1}`;
    const n = items.length;
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const A = items[i];
        const B = items[j];
        if (A.lesson.id === B.lesson.id && A.lesson.teachingMode === 'SplitTeaching') continue;
        const overlap =
          A.iv && B.iv ? timeIntervalsOverlap(A.iv, B.iv) : A.entry.slot === B.entry.slot;
        if (overlap) {
          union(i, j);
        }
      }
    }

    const components = new Map<number, typeof items>();
    for (let i = 0; i < n; i++) {
      const root = find(i);
      const list = components.get(root);
      if (list) list.push(items[i]);
      else components.set(root, [items[i]]);
    }

    for (const comp of components.values()) {
      if (comp.length < 2) continue;
      const first = comp[0];
      const groupNames = [
        ...new Set(comp.map((x) => groupMap.get(x.lesson.groupId)?.name || 'Guruh')),
      ].join(', ');
      const timeDetails = [
        ...new Set(comp.map((x) => formatIntervalLabel(x.lesson.groupId, x.entry.slot, slotsResolver))),
      ].join(' / ');
      const msg = `O'qituvchi vaqt to'qnashuvi: ${display} bir vaqtda ${comp.length} ta guruhda (${groupNames}, ${timeDetails})`;
      for (const x of comp) pushCellConflict(cellConflicts, x.entry.id, msg);
      criticalConflicts.push({
        id: `t-${bucketKey}-${first.entry.id}`,
        kind: 'teacher_overlap',
        type: "O'qituvchi bandligi to'qnashuvi",
        description: `${display} bir vaqtda ${comp.length} ta guruhda parallel qo'yilgan (${groupNames})! (${dayName}, ${timeDetails})`,
        day,
        slot: first.entry.slot,
        entryIds: comp.map((x) => x.entry.id),
        groupId: first.lesson.groupId,
      });
    }
  }

  // Detect GROUP overlaps strictly by (day, slot) para number
  for (const [key, entries] of byDaySlot) {
    if (entries.length < 2) continue;
    const [day, slot] = key.split('-').map(Number);
    const dayName = SCHEDULE_DAYS[day] || `Kun ${day + 1}`;
    const byGroup = new Map<string, { entry: TimetableEntry; lesson: Lesson }[]>();

    for (const e of entries) {
      const lesson = lessonMap.get(e.lessonId);
      if (!lesson) continue;
      const gList = byGroup.get(lesson.groupId);
      if (gList) gList.push({ entry: e, lesson });
      else byGroup.set(lesson.groupId, [{ entry: e, lesson }]);
    }

    for (const [gid, list] of byGroup) {
      if (list.length < 2) continue;
      // Match Rust GroupOverlapRule: SplitTeaching + SplitTeaching is allowed in the same group slot
      const collidingIds = new Set<string>();
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          if (!canShareGroupSlot(list[i].lesson, list[j].lesson)) {
            collidingIds.add(list[i].entry.id);
            collidingIds.add(list[j].entry.id);
          }
        }
      }
      if (collidingIds.size === 0) continue;

      const gName = groupMap.get(gid)?.name || 'Guruh';
      const msg = `Guruh konflikti: ${gName} uchun bir vaqtda bir nechta dars`;
      for (const id of collidingIds) pushCellConflict(cellConflicts, id, msg);
      criticalConflicts.push({
        id: `g-${key}-${gid}`,
        kind: 'group_overlap',
        type: "Guruh bandligi to'qnashuvi",
        description: `${gName} da bir vaqtda ${collidingIds.size} ta dars to'qnashgan! (${dayName}, ${slot + 1}-para)`,
        day,
        slot,
        entryIds: Array.from(collidingIds),
        groupId: gid,
      });
    }
  }

  // Real soft conflicts: Teacher gaps (calculated by actual time intervals when configured)
  let teacherGapCount = 0;
  for (const [tk, items] of teacherDaySlots) {
    const gaps = computeTeacherGapsFromEntries(items);
    if (gaps <= 0) continue;
    teacherGapCount += gaps;
    const sep = tk.lastIndexOf('|');
    const tid = tk.slice(0, sep);
    const day = Number(tk.slice(sep + 1));
    softConflicts.push({
      id: `tg-${tk}`,
      kind: 'teacher_gap',
      type: "O'qituvchi jadvalida oyna (bo'sh vaqt)",
      description: `${teacherNameMap.get(tid) || "O'qituvchi"} — ${SCHEDULE_DAYS[day] || `Kun ${day + 1}`}: ${gaps} para bo'shliq`,
      count: gaps,
      day,
    });
  }

  // Real soft conflicts: Group leading/morning AND internal gaps (catches empty 1-para when 2..4-para has lessons!)
  let groupGapCount = 0;
  for (const [gk, slots] of groupDaySlots) {
    const info = computeMorningAndInternalGaps(slots);
    if (info.count <= 0) continue;
    groupGapCount += info.count;
    const sep = gk.lastIndexOf('|');
    const gid = gk.slice(0, sep);
    const day = Number(gk.slice(sep + 1));
    const missingLabel = info.missing.map((s) => `${s + 1}-para`).join(', ');
    softConflicts.push({
      id: `gg-${gk}`,
      kind: 'morning_gap',
      type: "1–3-parada bo'sh qolgan dars o'rni",
      description: `${groupMap.get(gid)?.name || 'Guruh'} — ${SCHEDULE_DAYS[day] || `Kun ${day + 1}`}: ${missingLabel} bo'sh, lekin ${info.maxSlot + 1}-parada dars bor`,
      count: info.count,
      day,
      groupId: gid,
    });
  }

  // Real soft conflicts: Same subject repeated on the same day (unless allowed via consecutive_lessons)
  let sameDayDuplicateCount = 0;
  for (const [sk, info] of subjectGroupDay) {
    if (info.count <= 1) continue;
    const extra = info.count - 1;
    sameDayDuplicateCount += extra;
    const sName = subjectNameMap.get(info.subjectId) || 'Fan';
    const gName = groupMap.get(info.groupId)?.name || 'Guruh';
    softConflicts.push({
      id: `sd-${sk}`,
      kind: 'subject_same_day',
      type: 'Bir kunda takrorlangan fan',
      description: `${gName}: "${sName}" ${SCHEDULE_DAYS[info.day] || `Kun ${info.day + 1}`} kuni ${info.count} marta qo'yilgan`,
      count: extra,
      day: info.day,
      groupId: info.groupId,
    });
  }

  // Grounded recommendations
  if (criticalConflicts.length > 0) {
    recommendations.push(
      `Avval ${criticalConflicts.length} ta kritik to'qnashuvni "Avtomatik tuzatish" tugmasi yoki Muharrirda hal qiling.`
    );
  }
  if (sameDayDuplicateCount > 0) {
    recommendations.push(
      `${sameDayDuplicateCount} ta takroriy fan boshqa kunlarga yoyilsa yaxshi bo'ladi (agar para bo'lishi kerak bo'lsa, Qoidalar → Fan bog'liqliklarida belgilang).`
    );
  }
  if (teacherGapCount > 0) {
    recommendations.push(
      `O'qituvchilarda jami ${teacherGapCount} para oyna bor — darslarni ketma-ket paralarga zichlashtiring.`
    );
  }
  if (groupGapCount > 0) {
    recommendations.push(
      `Guruhlarda jami ${groupGapCount} ta bo'sh 1–3-para bor (masalan, 1-para bo'sh, lekin keyingi paralarda dars bor) — darslarni 1-, 2-, 3-paralarga zichlashtiring.`
    );
  }

  // Deterministic bounded quality score: hard conflicts weigh heavily, soft issues decay smoothly
  const softTotal = teacherGapCount + groupGapCount + sameDayDuplicateCount;
  const hardFactor = Math.max(0, 1 - criticalConflicts.length * 0.15);
  const qualityScore =
    criticalConflicts.length === 0
      ? Math.round(100 * Math.exp(-softTotal / 25))
      : Math.round(Math.min(75, 100 * hardFactor * Math.exp(-softTotal / 25)));

  return {
    criticalConflicts,
    softConflicts,
    recommendations,
    cellConflicts,
    qualityScore,
    teacherGapCount,
    groupGapCount,
    sameDayDuplicateCount,
  };
}

function hasHardConflictAt(
  lesson: Lesson,
  day: number,
  slot: number,
  _roomId: string,
  excludeIds: Set<string>,
  timetable: TimetableEntry[],
  lessonMap: Map<string, Lesson>,
  _groupMap: Map<string, Group>,
  _roomMap: Map<string, Room>,
  vacantTeacherIds: Set<string> = new Set(),
  closedDaySet: Set<number> = new Set(),
  blockedTeacherSet: Set<string> = new Set(),
  blockedSubjectSet: Set<string> = new Set(),
  blockedGroupSet: Set<string> = new Set(),
  teacherNameMap?: Map<string, string>,
  blockedTeacherGroupSet: Set<string> = new Set(),
  slotsResolver: GroupSlotsResolver = () => null
): boolean {
  if (blockedGroupSet.has(`${lesson.groupId}|${day}|${slot}`)) return true;
  if (closedDaySet.has(day)) return true;
  const gShift = _groupMap.get(lesson.groupId)?.shift === 2 ? 2 : 1;
  if (
    blockedSubjectSet.has(`${lesson.subjectId}|${day}|${slot}`) ||
    blockedSubjectSet.has(`${lesson.subjectId}|s${gShift}|${day}|${slot}`)
  ) {
    return true;
  }
  if (
    lesson.teacherIds.some(
      (tid) =>
        blockedTeacherSet.has(`${tid}|${day}|${slot}`) ||
        blockedTeacherSet.has(`${tid}|s${gShift}|${day}|${slot}`) ||
        blockedTeacherGroupSet.has(`${tid}|${lesson.groupId}|${day}|${slot}`)
    )
  ) {
    return true;
  }

  const lessonPersons = new Set<string>();
  if (teacherNameMap) {
    for (const tid of lesson.teacherIds) {
      if (vacantTeacherIds.has(tid)) continue;
      for (const p of splitIndividualTeacherNames(teacherNameMap.get(tid) || '')) {
        lessonPersons.add(p.key);
      }
    }
  }

  for (const e of timetable) {
    if (excludeIds.has(e.id) || e.day !== day) continue;
    const other = lessonMap.get(e.lessonId);
    if (!other) continue;
    // Group overlap strictly checks slot number
    if (other.groupId === lesson.groupId && e.slot === slot && !canShareGroupSlot(lesson, other)) {
      return true;
    }
    if (other.id === lesson.id && lesson.teachingMode === 'SplitTeaching') continue;
    // Teacher overlap checks actual time interval overlap when shift/group times are configured
    if (!intervalsOrSlotsOverlap(lesson.groupId, slot, other.groupId, e.slot, slotsResolver)) {
      continue;
    }
    if (
      lesson.teacherIds.some(
        (tid) => !vacantTeacherIds.has(tid) && other.teacherIds.includes(tid)
      )
    ) {
      return true;
    }
    if (teacherNameMap && lessonPersons.size > 0) {
      for (const otid of other.teacherIds) {
        if (vacantTeacherIds.has(otid)) continue;
        for (const p of splitIndividualTeacherNames(teacherNameMap.get(otid) || '')) {
          if (lessonPersons.has(p.key)) return true;
        }
      }
    }
  }
  return false;
}

function softPenaltyAt(
  lesson: Lesson,
  day: number,
  slot: number,
  excludeId: string,
  timetable: TimetableEntry[],
  lessonMap: Map<string, Lesson>,
  allowedConsecutive: Set<string>,
  slotsResolver: GroupSlotsResolver = () => null
): { penalty: number; sameDayDuplicate: boolean } {
  const teacherSlots: { slot: number; iv: TimeIntervalMinutes | null }[] = [
    { slot, iv: getSlotIntervalMinutes(slotsResolver(lesson.groupId), slot) },
  ];
  const groupSlots: number[] = [slot];
  let sameDayCount = 0;

  for (const e of timetable) {
    if (e.id === excludeId || e.day !== day) continue;
    const other = lessonMap.get(e.lessonId);
    if (!other) continue;
    if (other.groupId === lesson.groupId) {
      groupSlots.push(e.slot);
      if (other.subjectId === lesson.subjectId) sameDayCount++;
    }
    if (lesson.teacherIds.some((tid) => other.teacherIds.includes(tid))) {
      teacherSlots.push({ slot: e.slot, iv: getSlotIntervalMinutes(slotsResolver(other.groupId), e.slot) });
    }
  }

  const sameDayDuplicate = sameDayCount > 0 && !allowedConsecutive.has(lesson.subjectId);
  const penalty =
    (sameDayDuplicate ? sameDayCount * 5 : 0) +
    computeTeacherGapsFromEntries(teacherSlots) * 2 +
    computeMorningAndInternalGaps(groupSlots).count * 4;

  return { penalty, sameDayDuplicate };
}

export function findBestPlacement(
  entry: TimetableEntry,
  timetable: TimetableEntry[],
  lessons: Lesson[],
  groups: Group[],
  rooms: Room[],
  constraints: Constraint[] = [],
  teachers: Teacher[] = [],
  options: ScheduleRuleOptions = {}
): PlacementSuggestion | null {
  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const teacherNameMap = new Map(teachers.map((t) => [t.id, t.name]));
  const vacantTeacherIds = new Set(
    teachers.filter((t) => t.name.trim().toLowerCase() === 'vakant').map((t) => t.id)
  );
  const closedDaySet = new Set(options.closedDays || []);
  const blockedTeacherSet = new Set(
    (options.blockedTeacherSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const slotsResolver = createGroupSlotsResolver(groupMap, options);
  const lesson = lessonMap.get(entry.lessonId);
  if (!lesson) return null;
  const pairCount = getEffectivePairCount(lesson.groupId, slotsResolver, options.pairCount || SLOTS_PER_DAY);
  const preferEarlyDays = options.preferEarlyDays !== false;

  const allowedConsecutive = getAllowedConsecutiveSubjectIds(constraints);
  const excludeIds = new Set([entry.id]);

  // Rooms section removed: never fail due to room capacity/availability.
  const candidateRooms = [entry.roomId || 'no-room'];

  let best: PlacementSuggestion | null = null;
  let bestScore = Infinity;

  // Track current group daily lesson counts (excluding this entry) so all open days reach 3 paras first.
  const groupDayCounts = new Array<number>(SCHEDULE_DAYS.length).fill(0);
  for (const te of timetable) {
    if (te.id === entry.id) continue;
    const tl = lessonMap.get(te.lessonId);
    if (tl && tl.groupId === lesson.groupId && te.day >= 0 && te.day < SCHEDULE_DAYS.length) {
      groupDayCounts[te.day]++;
    }
  }
  const anyOpenDayUnder3 = SCHEDULE_DAYS.some((_, d) => !closedDaySet.has(d) && groupDayCounts[d] < 3);

  for (let day = 0; day < SCHEDULE_DAYS.length; day++) {
    if (closedDaySet.has(day)) continue;
    const dayCnt = groupDayCounts[day];
    const threeParaPenalty =
      (dayCnt >= 3 && anyOpenDayUnder3 ? 15 : 0) + dayCnt * 1.2 + (preferEarlyDays ? day * 0.08 : 0);
    for (let slot = 0; slot < pairCount; slot++) {
      if (day === entry.day && slot === entry.slot) {
        // Only consider staying if a different valid room solves a room/capacity conflict
        for (const roomId of candidateRooms) {
          if (roomId === entry.roomId) continue;
          if (
            !hasHardConflictAt(
              lesson,
              day,
              slot,
              roomId,
              excludeIds,
              timetable,
              lessonMap,
              groupMap,
              roomMap,
              vacantTeacherIds,
              closedDaySet,
              blockedTeacherSet,
              blockedSubjectSet,
              blockedGroupSet,
              teacherNameMap,
              blockedTeacherGroupSet,
              slotsResolver
            )
          ) {
            const soft = softPenaltyAt(lesson, day, slot, entry.id, timetable, lessonMap, allowedConsecutive, slotsResolver);
            const score = soft.penalty + threeParaPenalty + (slot >= 3 && anyOpenDayUnder3 ? 4 : 0);
            if (score < bestScore) {
              bestScore = score;
              best = { day, slot, roomId, softPenalty: soft.penalty, sameDayDuplicate: soft.sameDayDuplicate };
            }
            break;
          }
        }
        continue;
      }

      // Check room-independent conflict first for speed
      let pickedRoom: string | null = null;
      for (const roomId of candidateRooms) {
        if (
          !hasHardConflictAt(
            lesson,
            day,
            slot,
            roomId,
            excludeIds,
            timetable,
            lessonMap,
            groupMap,
            roomMap,
            vacantTeacherIds,
            closedDaySet,
            blockedTeacherSet,
            blockedSubjectSet,
            blockedGroupSet,
            teacherNameMap,
            blockedTeacherGroupSet,
            slotsResolver
          )
        ) {
          pickedRoom = roomId;
          break;
        }
      }
      if (!pickedRoom) continue;

      const soft = softPenaltyAt(lesson, day, slot, entry.id, timetable, lessonMap, allowedConsecutive, slotsResolver);
      // Prioritize filling all open days to 3 paras first (slots 0..2), then balanced overflow to 4th para.
      const score = soft.penalty + threeParaPenalty + (slot >= 3 && anyOpenDayUnder3 ? 4 : 0) + slot * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = {
          day,
          slot,
          roomId: pickedRoom,
          softPenalty: soft.penalty,
          sameDayDuplicate: soft.sameDayDuplicate,
        };
      }
    }
  }

  return best;
}

export function autoResolveConflicts(
  timetable: TimetableEntry[],
  lessons: Lesson[],
  teachers: Teacher[],
  groups: Group[],
  rooms: Room[],
  subjects: Subject[],
  constraints: Constraint[] = [],
  options: ScheduleRuleOptions = {}
): AutoResolveResult {
  const before = analyzeTimetableConflicts(
    timetable,
    lessons,
    teachers,
    groups,
    rooms,
    subjects,
    constraints,
    options
  );
  const beforeSoft = before.teacherGapCount + before.groupGapCount + before.sameDayDuplicateCount;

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

  const working = timetable.map((e) => ({ ...e }));
  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const teacherNameMap = new Map(teachers.map((t) => [t.id, t.name]));
  const vacantTeacherIds = new Set(
    teachers.filter((t) => t.name.trim().toLowerCase() === 'vakant').map((t) => t.id)
  );
  const closedDaySet = new Set(options.closedDays || []);
  const blockedTeacherSet = new Set(
    (options.blockedTeacherSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) =>
      b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
    )
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const slotsResolver = createGroupSlotsResolver(groupMap, options);
  const allowedConsecutive = getAllowedConsecutiveSubjectIds(constraints);
  const movedIds = new Set<string>();

  // Phase 1: Resolve hard conflicts using ALL involved entries (not just slice(1)):
  //   1a) Direct conflict-free empty-slot move
  //   1b) Safe 2-entry swap (same-group preferred, then cross-group)
  //   1c) Safe 2-step chain relocation (evict single blocker B -> free slot, place A -> B's slot)
  const MAX_HARD_PASSES = 6;
  const countHard = () =>
    analyzeTimetableConflicts(
      working,
      lessons,
      teachers,
      groups,
      rooms,
      subjects,
      constraints,
      options
    ).criticalConflicts.length;

  for (let pass = 0; pass < MAX_HARD_PASSES; pass++) {
    const analysis = analyzeTimetableConflicts(
      working,
      lessons,
      teachers,
      groups,
      rooms,
      subjects,
      constraints,
      options
    );
    if (analysis.criticalConflicts.length === 0) break;

    let improved = false;
    // Try EVERY entry involved in every conflict (later entries first, then first entry too!)
    const conflictEntryIds = new Set<string>();
    for (const c of analysis.criticalConflicts) {
      for (let k = c.entryIds.length - 1; k >= 0; k--) {
        conflictEntryIds.add(c.entryIds[k]);
      }
    }

    for (const entryId of conflictEntryIds) {
      const idx = working.findIndex((e) => e.id === entryId);
      if (idx === -1) continue;
      const entry = working[idx];
      const lessonA = lessonMap.get(entry.lessonId);
      if (!lessonA) continue;
      const curHard = countHard();
      if (curHard === 0) break;

      // Skip moving a conflict-free entry that already got resolved by an earlier step in this pass
      const entryAnalysis = analyzeTimetableConflicts(
        working,
        lessons,
        teachers,
        groups,
        rooms,
        subjects,
        constraints,
        options
      );
      if (!entryAnalysis.cellConflicts.has(entry.id)) continue;

      // 1a. Try direct conflict-free move
      const suggestion = findBestPlacement(
        entry,
        working,
        lessons,
        groups,
        rooms,
        constraints,
        teachers,
        options
      );
      if (suggestion) {
        working[idx] = { ...entry, day: suggestion.day, slot: suggestion.slot, roomId: suggestion.roomId };
        movedIds.add(entry.id);
        improved = true;
        continue;
      }

      // 1b. Safe 2-entry swap (check same-group first — keeps every other group untouched!)
      const isSplitA = lessonA.teachingMode === 'SplitTeaching';
      if (!isSplitA) {
        const swapCandidates: number[] = [];
        for (let j = 0; j < working.length; j++) {
          if (j === idx) continue;
          const other = working[j];
          if (other.day === entry.day && other.slot === entry.slot) continue;
          const lessonB = lessonMap.get(other.lessonId);
          if (!lessonB || lessonB.teachingMode === 'SplitTeaching') continue;
          if (lessonB.groupId === lessonA.groupId) swapCandidates.unshift(j);
          else swapCandidates.push(j);
        }

        let bestSwapIdx = -1;
        let bestSwapHard = curHard;
        let bestSwapSoft = Infinity;

        for (const j of swapCandidates) {
          const other = working[j];
          const lessonB = lessonMap.get(other.lessonId)!;
          const aDay = entry.day;
          const aSlot = entry.slot;
          const bDay = other.day;
          const bSlot = other.slot;
          const excl = new Set([entry.id, other.id]);

          const conflictA = hasHardConflictAt(
            lessonA,
            bDay,
            bSlot,
            entry.roomId,
            excl,
            working,
            lessonMap,
            groupMap,
            roomMap,
            vacantTeacherIds,
            closedDaySet,
            blockedTeacherSet,
            blockedSubjectSet,
            blockedGroupSet,
            teacherNameMap,
            blockedTeacherGroupSet,
            slotsResolver
          );
          if (conflictA) continue;

          const conflictB = hasHardConflictAt(
            lessonB,
            aDay,
            aSlot,
            other.roomId,
            excl,
            working,
            lessonMap,
            groupMap,
            roomMap,
            vacantTeacherIds,
            closedDaySet,
            blockedTeacherSet,
            blockedSubjectSet,
            blockedGroupSet,
            teacherNameMap,
            blockedTeacherGroupSet,
            slotsResolver
          );
          if (conflictB) continue;

          working[idx].day = bDay;
          working[idx].slot = bSlot;
          working[j].day = aDay;
          working[j].slot = aSlot;

          const nextAnalysis = analyzeTimetableConflicts(
            working,
            lessons,
            teachers,
            groups,
            rooms,
            subjects,
            constraints,
            options
          );
          const nextHard = nextAnalysis.criticalConflicts.length;
          const nextSoft =
            nextAnalysis.teacherGapCount + nextAnalysis.groupGapCount + nextAnalysis.sameDayDuplicateCount;

          if (nextHard < bestSwapHard || (nextHard === bestSwapHard && nextHard < curHard && nextSoft < bestSwapSoft)) {
            bestSwapHard = nextHard;
            bestSwapSoft = nextSoft;
            bestSwapIdx = j;
          }

          working[idx].day = aDay;
          working[idx].slot = aSlot;
          working[j].day = bDay;
          working[j].slot = bSlot;

          if (bestSwapHard === 0) break;
        }

        if (bestSwapIdx !== -1) {
          const tmpDay = working[idx].day;
          const tmpSlot = working[idx].slot;
          working[idx].day = working[bestSwapIdx].day;
          working[idx].slot = working[bestSwapIdx].slot;
          working[bestSwapIdx].day = tmpDay;
          working[bestSwapIdx].slot = tmpSlot;
          movedIds.add(working[idx].id);
          movedIds.add(working[bestSwapIdx].id);
          improved = true;
          continue;
        }

        // 1c. Safe 2-step chain relocation: find a non-split entry B in the same group
        //     where A fits in B's slot AND B can relocate to a conflict-free empty slot!
        const pairCount = getEffectivePairCount(lessonA.groupId, slotsResolver, options.pairCount || SLOTS_PER_DAY);
        let chained = false;
        for (let j = 0; j < working.length; j++) {
          if (j === idx) continue;
          const blocker = working[j];
          if (blocker.day === entry.day && blocker.slot === entry.slot) continue;
          const lessonB = lessonMap.get(blocker.lessonId);
          if (!lessonB || lessonB.groupId !== lessonA.groupId || lessonB.teachingMode === 'SplitTeaching') continue;

          const excl = new Set([entry.id, blocker.id]);
          const aFitsInB = !hasHardConflictAt(
            lessonA,
            blocker.day,
            blocker.slot,
            entry.roomId,
            excl,
            working,
            lessonMap,
            groupMap,
            roomMap,
            vacantTeacherIds,
            closedDaySet,
            blockedTeacherSet,
            blockedSubjectSet,
            blockedGroupSet,
            teacherNameMap,
            blockedTeacherGroupSet,
            slotsResolver
          );
          if (!aFitsInB) continue;

          // Save state and tentatively put A into B's slot
          const aDay = entry.day;
          const aSlot = entry.slot;
          const bDay = blocker.day;
          const bSlot = blocker.slot;
          working[idx].day = bDay;
          working[idx].slot = bSlot;

          // Find a conflict-free empty slot for B (excluding B itself; A is now in B's old slot)
          let bTargetDay = -1;
          let bTargetSlot = -1;
          for (let d = 0; d < SCHEDULE_DAYS.length && bTargetDay === -1; d++) {
            if (closedDaySet.has(d)) continue;
            for (let s = 0; s < pairCount; s++) {
              if (d === bDay && s === bSlot) continue;
              if (
                !hasHardConflictAt(
                  lessonB,
                  d,
                  s,
                  blocker.roomId,
                  new Set([blocker.id]),
                  working,
                  lessonMap,
                  groupMap,
                  roomMap,
                  vacantTeacherIds,
                  closedDaySet,
                  blockedTeacherSet,
                  blockedSubjectSet,
                  blockedGroupSet,
                  teacherNameMap,
                  blockedTeacherGroupSet,
                  slotsResolver
                )
              ) {
                bTargetDay = d;
                bTargetSlot = s;
                break;
              }
            }
          }

          if (bTargetDay !== -1) {
            working[j].day = bTargetDay;
            working[j].slot = bTargetSlot;
            if (countHard() < curHard) {
              movedIds.add(working[idx].id);
              movedIds.add(working[j].id);
              improved = true;
              chained = true;
              break;
            }
            working[j].day = bDay;
            working[j].slot = bSlot;
          }

          // Rollback A
          working[idx].day = aDay;
          working[idx].slot = aSlot;
        }
        if (chained) continue;

        // 1d. Cross-group single-blocker relocation: find an empty slot (d, s) for A where
        //     only ONE non-split entry B (from another group) blocks A, put A at (d, s),
        //     and move B to any conflict-free empty slot (d2, s2)!
        const teacherPersonsA = new Set<string>();
        for (const tid of lessonA.teacherIds) {
          if (vacantTeacherIds.has(tid)) continue;
          for (const p of splitIndividualTeacherNames(teacherNameMap.get(tid) || '')) {
            teacherPersonsA.add(p.key);
          }
        }
        let crossChained = false;
        for (let d = 0; d < SCHEDULE_DAYS.length && !crossChained; d++) {
          if (closedDaySet.has(d)) continue;
          if (blockedGroupSet.has(`${lessonA.groupId}|${d}|0`) && pairCount === 1) continue;
          for (let s = 0; s < pairCount && !crossChained; s++) {
            if (d === entry.day && s === entry.slot) continue;
            if (blockedGroupSet.has(`${lessonA.groupId}|${d}|${s}`)) continue;
            const shiftA = groupMap.get(lessonA.groupId)?.shift === 2 ? 2 : 1;
            if (
              blockedSubjectSet.has(`${lessonA.subjectId}|${d}|${s}`) ||
              blockedSubjectSet.has(`${lessonA.subjectId}|s${shiftA}|${d}|${s}`)
            ) continue;
            if (
              lessonA.teacherIds.some(
                (tid) =>
                  blockedTeacherSet.has(`${tid}|${d}|${s}`) ||
                  blockedTeacherSet.has(`${tid}|s${shiftA}|${d}|${s}`) ||
                  blockedTeacherGroupSet.has(`${tid}|${lessonA.groupId}|${d}|${s}`)
              )
            ) {
              continue;
            }

            // Gather ALL blockers at (d, s) for A (group by slot, teacher by actual time overlap)
            const blockerIndices: number[] = [];
            let groupBlockedHere = false;
            for (let j = 0; j < working.length; j++) {
              if (j === idx) continue;
              const other = working[j];
              if (other.day !== d) continue;
              const lessonB = lessonMap.get(other.lessonId);
              if (!lessonB) continue;
              if (lessonB.groupId === lessonA.groupId && other.slot === s && !canShareGroupSlot(lessonA, lessonB)) {
                groupBlockedHere = true;
                break;
              }
              if (!intervalsOrSlotsOverlap(lessonA.groupId, s, lessonB.groupId, other.slot, slotsResolver)) {
                continue;
              }
              let sharesTeacher = lessonA.teacherIds.some(
                (tid) => !vacantTeacherIds.has(tid) && lessonB.teacherIds.includes(tid)
              );
              if (!sharesTeacher && teacherPersonsA.size > 0) {
                for (const otid of lessonB.teacherIds) {
                  if (vacantTeacherIds.has(otid)) continue;
                  if (splitIndividualTeacherNames(teacherNameMap.get(otid) || '').some((p) => teacherPersonsA.has(p.key))) {
                    sharesTeacher = true;
                    break;
                  }
                }
              }
              if (sharesTeacher) blockerIndices.push(j);
            }
            if (groupBlockedHere || blockerIndices.length !== 1) continue;

            const bIdx = blockerIndices[0];
            const blocker = working[bIdx];
            const lessonB = lessonMap.get(blocker.lessonId);
            if (!lessonB || lessonB.teachingMode === 'SplitTeaching') continue;

            const aDay = entry.day;
            const aSlot = entry.slot;
            const bDay = blocker.day;
            const bSlot = blocker.slot;
            const bPairCount = getEffectivePairCount(lessonB.groupId, slotsResolver, options.pairCount || SLOTS_PER_DAY);

            // Temporarily move A to (d, s) and search for a conflict-free empty slot for B
            working[idx].day = d;
            working[idx].slot = s;

            let bTargetDay = -1;
            let bTargetSlot = -1;
            for (let d2 = 0; d2 < SCHEDULE_DAYS.length && bTargetDay === -1; d2++) {
              if (closedDaySet.has(d2)) continue;
              for (let s2 = 0; s2 < bPairCount; s2++) {
                if (d2 === d && s2 === s && lessonB.groupId === lessonA.groupId) continue;
                if (
                  !hasHardConflictAt(
                    lessonB,
                    d2,
                    s2,
                    blocker.roomId,
                    new Set([blocker.id]),
                    working,
                    lessonMap,
                    groupMap,
                    roomMap,
                    vacantTeacherIds,
                    closedDaySet,
                    blockedTeacherSet,
                    blockedSubjectSet,
                    blockedGroupSet,
                    teacherNameMap,
                    blockedTeacherGroupSet,
                    slotsResolver
                  )
                ) {
                  bTargetDay = d2;
                  bTargetSlot = s2;
                  break;
                }
              }
            }

            if (bTargetDay !== -1) {
              working[bIdx].day = bTargetDay;
              working[bIdx].slot = bTargetSlot;
              if (countHard() < curHard) {
                movedIds.add(working[idx].id);
                movedIds.add(working[bIdx].id);
                improved = true;
                crossChained = true;
                break;
              }
              working[bIdx].day = bDay;
              working[bIdx].slot = bSlot;
            }

            working[idx].day = aDay;
            working[idx].slot = aSlot;
          }
        }
        if (crossChained) continue;
      }
    }

    if (!improved) break;
  }

  // Phase 2: Reduce teacher/group gaps & same-day duplicates WITHOUT ever increasing hard or total soft conflicts
  const currentHardAfterP1 = countHard();
  const computeTotalSoft = () => {
    const a = analyzeTimetableConflicts(
      working,
      lessons,
      teachers,
      groups,
      rooms,
      subjects,
      constraints,
      options
    );
    return a.teacherGapCount + a.groupGapCount + a.sameDayDuplicateCount;
  };
  let bestSoftSoFar = computeTotalSoft();

  // 2a. Direct empty-slot moves that strictly lower total soft count
  for (let i = 0; i < working.length; i++) {
    const entry = working[i];
    const lesson = lessonMap.get(entry.lessonId);
    if (!lesson || lesson.teachingMode === 'SplitTeaching') continue;
    const curSoft = softPenaltyAt(lesson, entry.day, entry.slot, entry.id, working, lessonMap, allowedConsecutive, slotsResolver);
    if (curSoft.penalty <= 0) continue;

    const suggestion = findBestPlacement(
      entry,
      working,
      lessons,
      groups,
      rooms,
      constraints,
      teachers,
      options
    );
    if (suggestion && suggestion.softPenalty + 0.1 < curSoft.penalty) {
      const prevDay = entry.day;
      const prevSlot = entry.slot;
      const prevRoom = entry.roomId;
      working[i] = { ...entry, day: suggestion.day, slot: suggestion.slot, roomId: suggestion.roomId };
      const nextA = analyzeTimetableConflicts(
        working, lessons, teachers, groups, rooms, subjects, constraints, options
      );
      const nextSoft = nextA.teacherGapCount + nextA.groupGapCount + nextA.sameDayDuplicateCount;
      if (nextA.criticalConflicts.length <= currentHardAfterP1 && nextSoft < bestSoftSoFar) {
        bestSoftSoFar = nextSoft;
        movedIds.add(entry.id);
      } else {
        working[i] = { ...entry, day: prevDay, slot: prevSlot, roomId: prevRoom };
      }
    }
  }

  // 2b. Same-group slot swaps that strictly reduce total gaps/duplicates (max 16 improving swaps)
  const maxSoftSwaps = 16;
  for (let step = 0; step < maxSoftSwaps && bestSoftSoFar > 0; step++) {
    let swappedAny = false;
    for (let i = 0; i < working.length && !swappedAny; i++) {
      const a = working[i];
      const lessonA = lessonMap.get(a.lessonId);
      if (!lessonA || lessonA.teachingMode === 'SplitTeaching') continue;
      const softA = softPenaltyAt(lessonA, a.day, a.slot, a.id, working, lessonMap, allowedConsecutive, slotsResolver);
      if (softA.penalty <= 0) continue;

      for (let j = 0; j < working.length; j++) {
        if (j === i) continue;
        const b = working[j];
        if (b.day === a.day && b.slot === a.slot) continue;
        const lessonB = lessonMap.get(b.lessonId);
        if (!lessonB || lessonB.groupId !== lessonA.groupId || lessonB.teachingMode === 'SplitTeaching') continue;

        const excl = new Set([a.id, b.id]);
        if (
          hasHardConflictAt(
            lessonA, b.day, b.slot, a.roomId, excl, working, lessonMap, groupMap, roomMap,
            vacantTeacherIds, closedDaySet, blockedTeacherSet, blockedSubjectSet, blockedGroupSet,
            teacherNameMap, blockedTeacherGroupSet, slotsResolver
          )
        ) continue;
        if (
          hasHardConflictAt(
            lessonB, a.day, a.slot, b.roomId, excl, working, lessonMap, groupMap, roomMap,
            vacantTeacherIds, closedDaySet, blockedTeacherSet, blockedSubjectSet, blockedGroupSet,
            teacherNameMap, blockedTeacherGroupSet, slotsResolver
          )
        ) continue;

        const aDay = a.day, aSlot = a.slot;
        const bDay = b.day, bSlot = b.slot;
        working[i].day = bDay;
        working[i].slot = bSlot;
        working[j].day = aDay;
        working[j].slot = aSlot;

        const nextA = analyzeTimetableConflicts(
          working, lessons, teachers, groups, rooms, subjects, constraints, options
        );
        const nextSoft = nextA.teacherGapCount + nextA.groupGapCount + nextA.sameDayDuplicateCount;
        if (nextA.criticalConflicts.length <= currentHardAfterP1 && nextSoft < bestSoftSoFar) {
          bestSoftSoFar = nextSoft;
          movedIds.add(a.id);
          movedIds.add(b.id);
          swappedAny = true;
          break;
        }

        working[i].day = aDay;
        working[i].slot = aSlot;
        working[j].day = bDay;
        working[j].slot = bSlot;
      }
    }
    if (!swappedAny) break;
  }

  const after = analyzeTimetableConflicts(
    working,
    lessons,
    teachers,
    groups,
    rooms,
    subjects,
    constraints,
    options
  );
  const afterSoft = after.teacherGapCount + after.groupGapCount + after.sameDayDuplicateCount;

  // Never return a worse timetable than we started with
  const improved =
    after.criticalConflicts.length < before.criticalConflicts.length ||
    (after.criticalConflicts.length === before.criticalConflicts.length && afterSoft < beforeSoft);

  if (!improved) {
    return {
      entries: timetable,
      movedCount: 0,
      beforeHard: before.criticalConflicts.length,
      afterHard: before.criticalConflicts.length,
      beforeSoft,
      afterSoft: beforeSoft,
      beforeScore: before.qualityScore,
      afterScore: before.qualityScore,
    };
  }

  return {
    entries: working,
    movedCount: movedIds.size,
    beforeHard: before.criticalConflicts.length,
    afterHard: after.criticalConflicts.length,
    beforeSoft,
    afterSoft,
    beforeScore: before.qualityScore,
    afterScore: after.qualityScore,
  };
}

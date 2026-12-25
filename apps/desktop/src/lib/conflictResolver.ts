import type {
  Constraint,
  Group,
  Lesson,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../stores/useDataStore';
import { DEFAULT_PAIRS_PER_DAY, type BlockedEntitySlot, type BlockedTeacherGroupSlot } from './scheduleConfig';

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
  const allowedConsecutive = getAllowedConsecutiveSubjectIds(constraints);
  const closedDaySet = new Set(options.closedDays || []);
  const blockedTeacherSet = new Set(
    (options.blockedTeacherSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );

  // Index entries by (day, slot) for O(N) hard-conflict checks
  const byDaySlot = new Map<string, TimetableEntry[]>();
  const teacherDaySlots = new Map<string, number[]>();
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

    // Blocked teacher check (global or group-specific)
    for (const tid of lesson.teacherIds) {
      if (blockedTeacherSet.has(`${tid}|${e.day}|${e.slot}`)) {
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

    // Blocked subject check
    if (blockedSubjectSet.has(`${lesson.subjectId}|${e.day}|${e.slot}`)) {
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
    for (const tid of lesson.teacherIds) {
      const tk = `${tid}|${e.day}`;
      const arr = teacherDaySlots.get(tk);
      if (arr) arr.push(e.slot);
      else teacherDaySlots.set(tk, [e.slot]);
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

    // Detect overlaps inside each (day, slot) bucket
    for (const [key, entries] of byDaySlot) {
    if (entries.length < 2) continue;
    const [day, slot] = key.split('-').map(Number);
    const dayName = SCHEDULE_DAYS[day] || `Kun ${day + 1}`;

    const byTeacherPerson = new Map<string, { display: string; list: TimetableEntry[] }>();
    const byGroup = new Map<string, { entry: TimetableEntry; lesson: Lesson }[]>();

    for (const e of entries) {
      const lesson = lessonMap.get(e.lessonId);
      if (lesson) {
        const seenInLesson = new Set<string>();
        for (const tid of lesson.teacherIds) {
          const tName = teacherNameMap.get(tid) || '';
          const parts = splitIndividualTeacherNames(tName);
          if (parts.length === 0) {
            if (tName.trim().toLowerCase() === 'vakant') continue;
            if (!seenInLesson.has(`id:${tid}`)) {
              seenInLesson.add(`id:${tid}`);
              const cur = byTeacherPerson.get(`id:${tid}`);
              if (cur) cur.list.push(e);
              else byTeacherPerson.set(`id:${tid}`, { display: tName || "O'qituvchi", list: [e] });
            }
          } else {
            for (const p of parts) {
              if (!seenInLesson.has(p.key)) {
                seenInLesson.add(p.key);
                const cur = byTeacherPerson.get(p.key);
                if (cur) cur.list.push(e);
                else byTeacherPerson.set(p.key, { display: p.display, list: [e] });
              }
            }
          }
        }
        const gList = byGroup.get(lesson.groupId);
        if (gList) gList.push({ entry: e, lesson });
        else byGroup.set(lesson.groupId, [{ entry: e, lesson }]);
      }
    }

    for (const [personKey, { display, list }] of byTeacherPerson) {
      if (list.length < 2) continue;
      // Do not flag two halves of the exact same SplitTeaching lesson in the same slot as a parallel conflict
      let hasRealCollision = false;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = lessonMap.get(list[i].lessonId);
          const b = lessonMap.get(list[j].lessonId);
          const sameSplit =
            a && b && a.id === b.id && a.teachingMode === 'SplitTeaching';
          if (!sameSplit) {
            hasRealCollision = true;
            break;
          }
        }
        if (hasRealCollision) break;
      }
      if (!hasRealCollision) continue;
      const firstLesson = lessonMap.get(list[0].lessonId);
      const groupNames = [...new Set(list.map((e) => groupMap.get(lessonMap.get(e.lessonId)?.groupId || '')?.name || 'Guruh'))].join(', ');
      const msg = `O'qituvchi parallel to'qnashuvi: ${display} bir vaqtda ${list.length} ta guruhda (${groupNames})`;
      for (const e of list) pushCellConflict(cellConflicts, e.id, msg);
      criticalConflicts.push({
        id: `t-${key}-${personKey}`,
        kind: 'teacher_overlap',
        type: "O'qituvchi bandligi to'qnashuvi",
        description: `${display} bir vaqtda ${list.length} ta guruhda parallel qo'yilgan (${groupNames})! (${dayName}, ${slot + 1}-para)`,
        day,
        slot,
        entryIds: list.map((e) => e.id),
        groupId: firstLesson?.groupId,
      });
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

  // Real soft conflicts: Teacher gaps
  let teacherGapCount = 0;
  for (const [tk, slots] of teacherDaySlots) {
    const gaps = computeGaps(slots);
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
      : Math.round(Math.min(75, 100 * hardFactor * Math.exp(-softTotal / 40)));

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
  blockedTeacherGroupSet: Set<string> = new Set()
): boolean {
  if (blockedGroupSet.has(`${lesson.groupId}|${day}|${slot}`)) return true;
  if (closedDaySet.has(day)) return true;
  if (blockedSubjectSet.has(`${lesson.subjectId}|${day}|${slot}`)) return true;
  if (
    lesson.teacherIds.some(
      (tid) =>
        blockedTeacherSet.has(`${tid}|${day}|${slot}`) ||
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
    if (excludeIds.has(e.id) || e.day !== day || e.slot !== slot) continue;
    const other = lessonMap.get(e.lessonId);
    if (!other) continue;
    if (other.groupId === lesson.groupId && !canShareGroupSlot(lesson, other)) return true;
    if (other.id === lesson.id && lesson.teachingMode === 'SplitTeaching') continue;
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
  allowedConsecutive: Set<string>
): { penalty: number; sameDayDuplicate: boolean } {
  const teacherSlots: number[] = [slot];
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
      teacherSlots.push(e.slot);
    }
  }

  const sameDayDuplicate = sameDayCount > 0 && !allowedConsecutive.has(lesson.subjectId);
  const penalty =
    (sameDayDuplicate ? sameDayCount * 5 : 0) +
    computeGaps(teacherSlots) * 2 +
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
    (options.blockedTeacherSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const pairCount = Math.max(1, options.pairCount || SLOTS_PER_DAY);
  const preferEarlyDays = options.preferEarlyDays !== false;

  const lesson = lessonMap.get(entry.lessonId);
  if (!lesson) return null;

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
              blockedTeacherGroupSet
            )
          ) {
            const soft = softPenaltyAt(lesson, day, slot, entry.id, timetable, lessonMap, allowedConsecutive);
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
            blockedTeacherGroupSet
          )
        ) {
          pickedRoom = roomId;
          break;
        }
      }
      if (!pickedRoom) continue;

      const soft = softPenaltyAt(lesson, day, slot, entry.id, timetable, lessonMap, allowedConsecutive);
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
    (options.blockedTeacherSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const blockedTeacherGroupSet = new Set(
    (options.blockedTeacherGroupSlots || []).map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)
  );
  const blockedSubjectSet = new Set(
    (options.blockedSubjectSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const blockedGroupSet = new Set(
    (options.blockedGroupSlots || []).map((b) => `${b.id}|${b.day}|${b.slot}`)
  );
  const allowedConsecutive = getAllowedConsecutiveSubjectIds(constraints);
  const movedIds = new Set<string>();

  // Phase 1: Resolve hard conflicts (direct move first, then safe 2-entry swap)
  const MAX_HARD_PASSES = 3;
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
    const conflictEntryIds = new Set<string>();
    for (const c of analysis.criticalConflicts) {
      // Keep first entry anchored if possible, move later ones first
      const ids = c.entryIds.length > 1 ? c.entryIds.slice(1) : c.entryIds;
      for (const id of ids) conflictEntryIds.add(id);
    }

    for (const entryId of conflictEntryIds) {
      const idx = working.findIndex((e) => e.id === entryId);
      if (idx === -1) continue;
      const entry = working[idx];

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

      // 1b. Try swapping (day, slot) with another entry if it strictly reduces hard conflicts
      const curHard = analyzeTimetableConflicts(
        working,
        lessons,
        teachers,
        groups,
        rooms,
        subjects,
        constraints,
        options
      ).criticalConflicts.length;
      const lessonA = lessonMap.get(entry.lessonId);
      if (!lessonA) continue;

      let bestSwapIdx = -1;
      let bestSwapHard = curHard;

      for (let j = 0; j < working.length; j++) {
        if (j === idx) continue;
        const other = working[j];
        if (other.day === entry.day && other.slot === entry.slot) continue;
        const lessonB = lessonMap.get(other.lessonId);
        if (!lessonB) continue;

        // Swap in-place, check, revert
        const aDay = entry.day, aSlot = entry.slot;
        const bDay = other.day, bSlot = other.slot;
        working[idx].day = bDay;
        working[idx].slot = bSlot;
        working[j].day = aDay;
        working[j].slot = aSlot;

        const excl = new Set([working[idx].id, working[j].id]);
        const conflictA = hasHardConflictAt(
          lessonA,
          bDay,
          bSlot,
          working[idx].roomId,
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
          blockedTeacherGroupSet
        );
        const conflictB = hasHardConflictAt(
          lessonB,
          aDay,
          aSlot,
          working[j].roomId,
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
          blockedTeacherGroupSet
        );

        if (!conflictA && !conflictB) {
          const nextHard = analyzeTimetableConflicts(
            working,
            lessons,
            teachers,
            groups,
            rooms,
            subjects,
            constraints,
            options
          ).criticalConflicts.length;
          if (nextHard < bestSwapHard) {
            bestSwapHard = nextHard;
            bestSwapIdx = j;
          }
        }

        // Restore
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
      }
    }

    if (!improved) break;
  }

  // Phase 2: Relocate same-day duplicate subjects & gaps without introducing hard conflicts
  const afterHardPhase = analyzeTimetableConflicts(
    working,
    lessons,
    teachers,
    groups,
    rooms,
    subjects,
    constraints,
    options
  );
  if (afterHardPhase.criticalConflicts.length === 0) {
    for (let i = 0; i < working.length; i++) {
      const entry = working[i];
      const lesson = lessonMap.get(entry.lessonId);
      if (!lesson) continue;
      const curSoft = softPenaltyAt(lesson, entry.day, entry.slot, entry.id, working, lessonMap, allowedConsecutive);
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
        working[i] = { ...entry, day: suggestion.day, slot: suggestion.slot, roomId: suggestion.roomId };
        movedIds.add(entry.id);
      }
    }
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

import type { TimetableEntry } from '../stores/useDataStore';
import type { ConflictAnalysis, CriticalConflictItem } from './conflictResolver';
import { SCHEDULE_DAYS } from './conflictResolver';

export interface EntryMove {
  entryId: string;
  lessonId: string;
  fromDay: number;
  fromSlot: number;
  toDay: number;
  toSlot: number;
}

export interface FixOption {
  moves: EntryMove[];
  entries: TimetableEntry[];
  hard: number;
  soft: number;
  score: number;
}

export interface FixSuggestions {
  options: FixOption[];
  /** Yechim topilmasa: nechta variant qaysi sababga ko'ra yaroqsiz bo'ldi */
  blocked: { teacher: number; group: number; closed: number };
}

export const softTotalOf = (a: ConflictAnalysis) =>
  a.teacherGapCount + a.groupGapCount + a.sameDayDuplicateCount;

export function diffMoves(before: TimetableEntry[], after: TimetableEntry[]): EntryMove[] {
  const old = new Map(before.map((e) => [e.id, e]));
  return after.flatMap((e) => {
    const o = old.get(e.id);
    if (!o || (o.day === e.day && o.slot === e.slot)) return [];
    return [{ entryId: e.id, lessonId: e.lessonId, fromDay: o.day, fromSlot: o.slot, toDay: e.day, toSlot: e.slot }];
  });
}

/**
 * Bitta to'qnashuv uchun aniq variantlar: bo'sh katakka ko'chirish yoki shu guruh ichida o'rin almashtirish.
 * Variant faqat to'qnashuv yo'qolsa VA birorta yangi kritik xato chiqmasa taklif qilinadi.
 */
export function suggestFixes(params: {
  conflict: CriticalConflictItem;
  timetable: TimetableEntry[];
  analyze: (t: TimetableEntry[]) => ConflictAnalysis;
  groupOfLesson: (lessonId: string) => string | undefined;
  pairCount: number;
  closedDays: number[];
  limit?: number;
}): FixSuggestions {
  const { conflict, timetable, analyze, groupOfLesson, pairCount, closedDays, limit = 3 } = params;
  const current = analyze(timetable);
  const existing = new Set(current.criticalConflicts.map((c) => c.id));
  const blocked = { teacher: 0, group: 0, closed: 0 };
  const found: FixOption[] = [];
  const seen = new Set<string>();

  const tryEntries = (next: TimetableEntry[]) => {
    const moves = diffMoves(timetable, next);
    if (moves.length === 0) return;
    const key = moves.map((m) => `${m.entryId}>${m.toDay}.${m.toSlot}`).sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const a = analyze(next);
    const fresh = a.criticalConflicts.filter((c) => !existing.has(c.id));
    const stillThere = a.criticalConflicts.some((c) => c.id === conflict.id);
    if (!stillThere && fresh.length === 0 && a.criticalConflicts.length < current.criticalConflicts.length) {
      found.push({ moves, entries: next, hard: a.criticalConflicts.length, soft: softTotalOf(a), score: a.qualityScore });
      return;
    }
    if (fresh.some((c) => c.kind === 'teacher_overlap')) blocked.teacher++;
    else if (fresh.some((c) => c.kind === 'group_overlap')) blocked.group++;
    else if (fresh.length > 0) blocked.closed++;
  };

  for (const entryId of conflict.entryIds) {
    const entry = timetable.find((e) => e.id === entryId);
    if (!entry) continue;
    // Bir darsning shu katakdagi hamma yozuvi (guruhchalar) birga ko'chadi
    const unit = new Set(
      timetable
        .filter((e) => e.lessonId === entry.lessonId && e.day === entry.day && e.slot === entry.slot)
        .map((e) => e.id)
    );
    const groupId = groupOfLesson(entry.lessonId);
    for (let day = 0; day < SCHEDULE_DAYS.length; day++) {
      if (closedDays.includes(day)) continue;
      for (let slot = 0; slot < pairCount; slot++) {
        if (day === entry.day && slot === entry.slot) continue;
        const moved = timetable.map((e) => (unit.has(e.id) ? { ...e, day, slot } : e));
        tryEntries(moved);
        const occupied = timetable.filter(
          (e) => e.day === day && e.slot === slot && groupOfLesson(e.lessonId) === groupId
        );
        if (occupied.length > 0) {
          const ids = new Set(occupied.map((e) => e.id));
          tryEntries(moved.map((e) => (ids.has(e.id) ? { ...e, day: entry.day, slot: entry.slot } : e)));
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
  return { options: found.slice(0, limit), blocked };
}
